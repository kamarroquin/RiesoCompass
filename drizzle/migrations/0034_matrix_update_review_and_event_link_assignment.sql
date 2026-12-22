alter table public.matrix_updates
  add column if not exists assigned_to uuid,
  add column if not exists assigned_name text,
  add column if not exists assigned_at timestamptz,
  add column if not exists reviewed_at timestamptz,
  add column if not exists reviewed_by uuid,
  add column if not exists reviewed_by_name text;

create table public.matrix_update_decisions (
  update_id uuid not null references public.matrix_updates(id) on delete cascade,
  risk_id uuid not null references public.risks(id) on delete cascade,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  decision text not null check (decision in ('validar', 'devolver')),
  note text,
  decided_by uuid not null,
  decided_by_name text,
  decided_at timestamptz not null default now(),
  applied_at timestamptz,
  primary key (update_id, risk_id)
);
grant select on public.matrix_update_decisions to authenticated;
alter table public.matrix_update_decisions enable row level security;
-- Risk staff see every decision; owners see only applied ones of the reports they may read.
create policy "read matrix update decisions" on public.matrix_update_decisions for select to authenticated
  using (organization_id = (select public.current_org_id())
    and ((select public.is_org_staff()) or (applied_at is not null and update_id in (select u.id from public.matrix_updates u))));

-- Closes the other Risk staff's alerts of a monthly report once someone attends it.
create or replace function public.matrix_update_taken(_update uuid, _by uuid, _name text) returns void
  language plpgsql security definer set search_path to 'public' as $$
begin
  update public.notifications n set read = true, taken_by_name = _name
    where n.matrix_update_id = _update and n.kind = 'matrix_update' and n.user_id <> _by;
end $$;
revoke all on function public.matrix_update_taken(uuid, uuid, text) from public, anon, authenticated;

-- One risk of a monthly report: validate or send back. Kept pending until apply_matrix_update. A null decision removes it.
create or replace function public.decide_matrix_update(p_update uuid, p_risk uuid, p_decision text, p_note text default null) returns void
  language plpgsql security definer set search_path to 'public' as $$
declare uid uuid := auth.uid(); org uuid := public.current_org_id(); adm boolean := public.is_org_admin();
  u public.matrix_updates; r public.risks; who text; note text := left(nullif(trim(coalesce(p_note, '')), ''), 900);
begin
  if uid is null or org is null or not public.is_org_staff() then raise exception 'not allowed'; end if;
  select * into u from public.matrix_updates where id = p_update and organization_id = org for update;
  if not found then raise exception 'not allowed'; end if;
  if u.reviewed_at is not null then raise exception 'report already reviewed'; end if;
  if not adm and u.assigned_to is not null and u.assigned_to <> uid then raise exception 'taken by %', coalesce(u.assigned_name, '—'); end if;
  if p_risk is null or not (p_risk = any (u.risk_ids)) then raise exception 'risk is not part of this report'; end if;
  if p_decision is null then
    delete from public.matrix_update_decisions where update_id = u.id and risk_id = p_risk and applied_at is null;
    return;
  end if;
  if p_decision not in ('validar', 'devolver') then raise exception 'unknown decision'; end if;
  if p_decision = 'devolver' and note is null then raise exception 'say what the owner must correct'; end if;
  select * into r from public.risks where id = p_risk and organization_id = org;
  if not found or r.archived_at is not null or r.status <> 'enviado' then raise exception 'risk is not waiting for review'; end if;
  if not adm and r.assigned_to is not null and r.assigned_to <> uid then raise exception 'taken by %', coalesce(r.assigned_name, '—'); end if;
  select coalesce(nullif(trim(full_name), ''), email) into who from public.profiles where id = uid;
  if u.assigned_to is null then
    update public.matrix_updates set assigned_to = uid, assigned_name = who, assigned_at = now() where id = u.id;
    perform public.matrix_update_taken(u.id, uid, who);
  end if;
  insert into public.matrix_update_decisions (update_id, risk_id, organization_id, decision, note, decided_by, decided_by_name)
    values (u.id, p_risk, org, p_decision, note, uid, who)
    on conflict (update_id, risk_id) do update set decision = excluded.decision, note = excluded.note,
      decided_by = excluded.decided_by, decided_by_name = excluded.decided_by_name, decided_at = now();
end $$;
revoke all on function public.decide_matrix_update(uuid, uuid, text, text) from public, anon;
grant execute on function public.decide_matrix_update(uuid, uuid, text, text) to authenticated;

-- Applies every pending decision of a monthly report and closes it. Every risk still waiting must have a decision.
create or replace function public.apply_matrix_update(p_update uuid) returns jsonb
  language plpgsql security definer set search_path to 'public' as $$
declare uid uuid := auth.uid(); org uuid := public.current_org_id(); adm boolean := public.is_org_admin();
  u public.matrix_updates; d record; who text; per text; ok integer := 0; back integer := 0;
begin
  if uid is null or org is null or not public.is_org_staff() then raise exception 'not allowed'; end if;
  select * into u from public.matrix_updates where id = p_update and organization_id = org for update;
  if not found then raise exception 'not allowed'; end if;
  if u.reviewed_at is not null then raise exception 'report already reviewed'; end if;
  if not adm and u.assigned_to is not null and u.assigned_to <> uid then raise exception 'taken by %', coalesce(u.assigned_name, '—'); end if;
  -- Decisions on risks that are no longer waiting (attended elsewhere meanwhile) are dropped.
  delete from public.matrix_update_decisions x where x.update_id = u.id and x.applied_at is null
    and not exists (select 1 from public.risks r where r.id = x.risk_id and r.status = 'enviado' and r.archived_at is null);
  if exists (select 1 from public.risks r where r.id = any (u.risk_ids) and r.organization_id = org and r.status = 'enviado' and r.archived_at is null
      and not exists (select 1 from public.matrix_update_decisions x where x.update_id = u.id and x.risk_id = r.id and x.applied_at is null)) then
    raise exception 'decide every risk first';
  end if;
  per := to_char(u.period, 'MM/YYYY');
  select coalesce(nullif(trim(full_name), ''), email) into who from public.profiles where id = uid;
  for d in select x.* from public.matrix_update_decisions x where x.update_id = u.id and x.applied_at is null order by x.decided_at, x.risk_id loop
    -- log_risk_change writes the history row (with the frozen valuation on validation) and refuses a risk another analyst has.
    if d.decision = 'validar' then
      update public.risks set status = 'validado', change_reason = left('Reporte mensual ' || per || ': validado' || coalesce('. ' || d.note, ''), 1000) where id = d.risk_id;
      ok := ok + 1;
    else
      update public.risks set status = 'borrador', change_reason = left('Devuelto para corrección: ' || d.note, 1000) where id = d.risk_id;
      back := back + 1;
    end if;
    update public.matrix_update_decisions set applied_at = now() where update_id = d.update_id and risk_id = d.risk_id;
  end loop;
  update public.matrix_updates set reviewed_at = now(), reviewed_by = uid, reviewed_by_name = who,
    assigned_to = coalesce(assigned_to, uid), assigned_name = coalesce(assigned_name, who), assigned_at = coalesce(assigned_at, now()) where id = u.id;
  perform public.matrix_update_taken(u.id, uid, who);
  if u.submitted_by <> uid then
    insert into public.notifications (user_id, kind, message, matrix_update_id)
      values (u.submitted_by, 'matrix_update_reviewed',
        left('Actualización de Matriz de Riesgos de ' || concat_ws(' / ', u.unit_name, u.area_name) || ' · ' || per || ' — Revisado: ' || ok || ' validados, ' || back || ' devueltos', 480), u.id);
  end if;
  return jsonb_build_object('validated', ok, 'returned', back);
end $$;
revoke all on function public.apply_matrix_update(uuid) from public, anon;
grant execute on function public.apply_matrix_update(uuid) to authenticated;

-- Linking an event to a risk (or creating a risk from it) gives that risk to whoever attended the event, when nobody has it.
create or replace function public.review_event(p_event uuid, p_outcome text, p_note text, p_risk uuid default null::uuid, p_event_type uuid default null::uuid)
 returns void language plpgsql security definer set search_path to 'public' as $function$
declare uid uuid := auth.uid(); e public.events; r public.risks; my_role text; who text; note text := left(nullif(trim(coalesce(p_note, '')), ''), 2000);
begin
  if uid is null then raise exception 'not allowed'; end if;
  select * into e from public.events where id = p_event for update;
  if not found or e.organization_id is distinct from public.current_org_id() then raise exception 'not allowed'; end if;
  select m.role::text into my_role from public.organization_members m where m.organization_id = e.organization_id and m.user_id = uid;
  if my_role is null or my_role not in ('admin', 'analyst') then raise exception 'not allowed'; end if;
  -- Taken by another analyst: only that analyst or an administrator may review it.
  if my_role = 'analyst' and e.assigned_to is not null and e.assigned_to <> uid then
    raise exception 'taken by %', coalesce(e.assigned_name, '—');
  end if;
  if note is null then raise exception 'review note required'; end if;
  if e.reviewed_at is not null then raise exception 'event already reviewed'; end if;
  if p_outcome not in ('kept', 'linked', 'new_risk') then raise exception 'unknown outcome'; end if;
  if e.risk_id is not null then raise exception 'event is linked to a risk; review it on the risk'; end if;
  if p_outcome in ('linked', 'new_risk') and (p_risk is null or not exists (select 1 from public.risks x where x.id = p_risk and x.organization_id = e.organization_id)) then
    raise exception 'risk not found in this organization';
  end if;
  select coalesce(nullif(trim(full_name), ''), email) into who from public.profiles where id = uid;
  if my_role = 'analyst' and e.assigned_to is null then
    update public.events set assigned_to = uid, assigned_at = now(), assigned_name = who,
      review_note = left(concat_ws(' — ', review_note, public.assign_text(null, who, who, true)), 2000) where id = e.id;
    perform public.item_taken('event', e.id, uid, who);
  end if;
  if p_event_type is not null then
    update public.events set event_type_id = p_event_type, category_id = public.event_type_level1(p_event_type, e.organization_id) where id = e.id;
  end if;
  if p_outcome = 'kept' then
    update public.events set reviewed_at = now(), reviewed_by = uid, review_outcome = 'kept', review_note = left(concat_ws(' — ', review_note, note), 2000) where id = e.id;
    return;
  end if;
  if p_outcome = 'linked' then
    update public.events set risk_id = p_risk, review_note = left(concat_ws(' — ', review_note, note), 2000) where id = e.id;
    update public.risks set needs_review = true where id = p_risk;
  else
    update public.events set risk_id = p_risk, reviewed_at = now(), reviewed_by = uid, review_outcome = 'new_risk', review_note = left(concat_ws(' — ', review_note, note), 2000) where id = e.id;
  end if;
  select * into r from public.risks where id = p_risk for update;
  if r.assigned_to is null then
    -- log_risk_change writes the history row and closes the other staff's alerts.
    perform set_config('app.assign_item', '1', true);
    update public.risks set assigned_to = uid, assigned_at = now(), assigned_name = who where id = r.id;
    perform set_config('app.assign_item', '', true);
  elsif r.assigned_to <> uid and p_outcome = 'linked' then
    -- Someone else has the risk: it stays theirs (analysts never reassign) and they are told about the event.
    insert into public.notifications (user_id, risk_id, event_id, kind, message) values (r.assigned_to, r.id, e.id, 'event', left(e.description, 300));
  end if;
end $function$;