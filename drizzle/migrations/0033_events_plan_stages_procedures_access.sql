-- Event reports: when it happened, affectations, related procedure.
alter table public.events
  add column occurrence text,
  add column effects jsonb not null default '{}'::jsonb,
  add column process_id uuid references public.processes(id),
  add column process_unknown boolean not null default false,
  add column date_known boolean not null default true;
alter table public.events add constraint events_occurrence_check check (occurrence is null or occurrence in ('ocurrio', 'puede_repetirse', 'no_ocurre'));
create index events_process_idx on public.events (process_id);

CREATE OR REPLACE FUNCTION public.prepare_event()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  new.reviewed_at := null; new.reviewed_by := null; new.review_note := null; new.review_outcome := null;
  if new.risk_id is not null then
    select r.organization_id, coalesce(new.area_id, r.area_id) into new.organization_id, new.area_id from public.risks r where r.id = new.risk_id;
  end if;
  if new.organization_id is null then raise exception 'no active organization'; end if;
  if new.area_id is not null and not exists (select 1 from public.areas a where a.id = new.area_id and a.organization_id = new.organization_id) then
    raise exception 'area is not in this organization';
  end if;
  if new.category_id is not null and not exists (select 1 from public.risk_categories c where c.id = new.category_id and c.organization_id = new.organization_id) then
    raise exception 'category is not in this organization';
  end if;
  if new.process_id is not null then
    if not exists (select 1 from public.processes p where p.id = new.process_id and p.organization_id = new.organization_id) then
      raise exception 'procedure is not in this organization';
    end if;
    new.process_unknown := false;
  end if;
  -- Affectations: only the six known kinds, as short texts.
  new.effects := coalesce((select jsonb_object_agg(e.key, left(trim(e.value #>> '{}'), 1000)) from jsonb_each(case when jsonb_typeof(new.effects) = 'object' then new.effects else '{}'::jsonb end) e
    where e.key in ('clientes', 'operaciones', 'recursos', 'informacion', 'cumplimiento', 'otros') and jsonb_typeof(e.value) = 'string' and trim(e.value #>> '{}') <> ''), '{}'::jsonb);
  -- Reports from the events page say whether it already happened; they must name a procedure (or say it is unknown)
  -- and at least one affectation, and only Risk staff choose the related risk.
  if new.occurrence is not null then
    if new.process_id is null and not new.process_unknown then raise exception 'say which procedure the event relates to'; end if;
    if new.effects = '{}'::jsonb and coalesce(new.loss_amount, 0) <= 0 then raise exception 'describe at least one affectation'; end if;
    if new.risk_id is not null and not public.is_org_staff() then raise exception 'only Risk links an event to a risk'; end if;
  end if;
  if new.event_type_id is not null then
    new.category_id := public.event_type_level1(new.event_type_id, new.organization_id);
  end if;
  return new;
end $function$;

-- Stages of an action plan: each with a due date and a named responsible; Risk verifies a finished stage.
create table public.action_plan_steps (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.action_plans(id) on delete cascade,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  position integer not null default 1,
  description text not null,
  responsible_name text not null,
  due_date date not null,
  done_at timestamptz, done_by uuid, done_by_name text, done_note text,
  verified_at timestamptz, verified_by uuid, verified_by_name text,
  created_by uuid,
  created_at timestamptz not null default now()
);
create index action_plan_steps_plan_idx on public.action_plan_steps (plan_id, position);
create index action_plan_steps_org_idx on public.action_plan_steps (organization_id);
grant select on public.action_plan_steps to authenticated;
grant all on public.action_plan_steps to service_role;
alter table public.action_plan_steps enable row level security;
create policy "read action plan steps" on public.action_plan_steps for select to authenticated
  using (plan_id in (select id from public.action_plans));

-- Private helper: inserts the stages after the callers checked who may add them.
create function public.insert_plan_steps(p_plan uuid, p_steps jsonb) returns integer
language plpgsql security definer set search_path = public as $$
declare p public.action_plans; s jsonb; n integer := 0; pos integer; d text; who text; due date;
begin
  select * into p from public.action_plans where id = p_plan;
  if not found then raise exception 'not allowed'; end if;
  if p_steps is null or jsonb_typeof(p_steps) <> 'array' or jsonb_array_length(p_steps) > 30 then raise exception 'invalid stages'; end if;
  select coalesce(max(position), 0) into pos from public.action_plan_steps where plan_id = p.id;
  for s in select t.value from jsonb_array_elements(p_steps) t loop
    d := left(nullif(trim(coalesce(s ->> 'description', '')), ''), 1000);
    who := left(nullif(trim(coalesce(s ->> 'responsible', '')), ''), 200);
    due := nullif(s ->> 'due', '')::date;
    if d is null or who is null or due is null then raise exception 'each stage needs a description, a responsible and a due date'; end if;
    pos := pos + 1; n := n + 1;
    insert into public.action_plan_steps (plan_id, organization_id, position, description, responsible_name, due_date, created_by)
      values (p.id, p.organization_id, pos, d, who, due, auth.uid());
  end loop;
  return n;
end $$;
revoke all on function public.insert_plan_steps(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.insert_plan_steps(uuid, jsonb) to service_role;

-- A plan with its stages in one transaction. Without a due date the plan is due with its last stage.
create function public.create_action_plan_with_steps(p_risk uuid, p_description text, p_control uuid default null, p_responsible uuid default null, p_due date default null, p_note text default null, p_steps jsonb default '[]'::jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare pid uuid; steps jsonb := coalesce(p_steps, '[]'::jsonb); due date := p_due;
begin
  if jsonb_typeof(steps) <> 'array' then raise exception 'invalid stages'; end if;
  if due is null then select max(nullif(t.value ->> 'due', '')::date) into due from jsonb_array_elements(steps) t; end if;
  pid := public.create_action_plan(p_risk, p_description, p_control, p_responsible, due, p_note);
  if jsonb_array_length(steps) > 0 then perform public.insert_plan_steps(pid, steps); end if;
  return pid;
end $$;
revoke all on function public.create_action_plan_with_steps(uuid, text, uuid, uuid, date, text, jsonb) from public, anon;
grant execute on function public.create_action_plan_with_steps(uuid, text, uuid, uuid, date, text, jsonb) to authenticated, service_role;

-- Stages added later: Risk staff, or the plan's responsible person while the plan is open.
create function public.add_plan_steps(p_plan uuid, p_steps jsonb) returns integer
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); p public.action_plans; staff boolean; actor text; n integer;
begin
  if uid is null then raise exception 'not allowed'; end if;
  select * into p from public.action_plans where id = p_plan for update;
  if not found or p.organization_id is distinct from public.current_org_id() then raise exception 'not allowed'; end if;
  select (x.role::text in ('admin', 'analyst')) into staff from public.organization_members x where x.organization_id = p.organization_id and x.user_id = uid;
  if not found or not (staff or p.responsible_id = uid) then raise exception 'not allowed'; end if;
  if p.status in ('completado', 'cancelado') then raise exception 'the plan is closed'; end if;
  n := public.insert_plan_steps(p.id, p_steps);
  if n > 0 then
    select coalesce(nullif(trim(full_name), ''), email) into actor from public.profiles where id = uid;
    insert into public.action_plan_updates (plan_id, changed_by, changed_by_name, status, due_date, note) values (p.id, uid, actor, p.status, p.due_date, 'Etapas agregadas: ' || n);
  end if;
  return n;
end $$;
revoke all on function public.add_plan_steps(uuid, jsonb) from public, anon;
grant execute on function public.add_plan_steps(uuid, jsonb) to authenticated, service_role;

-- 'done': the responsible person or Risk marks a stage as fulfilled. 'verify' / 'reject': only Risk, on a fulfilled stage.
create function public.set_plan_step(p_step uuid, p_action text, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); s public.action_plan_steps; p public.action_plans; staff boolean; actor text; label text; msg text;
  note text := left(nullif(trim(coalesce(p_note, '')), ''), 1000);
begin
  if uid is null then raise exception 'not allowed'; end if;
  select * into s from public.action_plan_steps where id = p_step for update;
  if not found then raise exception 'not allowed'; end if;
  select * into p from public.action_plans where id = s.plan_id for update;
  if p.organization_id is distinct from public.current_org_id() then raise exception 'not allowed'; end if;
  select (x.role::text in ('admin', 'analyst')) into staff from public.organization_members x where x.organization_id = p.organization_id and x.user_id = uid;
  if not found then raise exception 'not allowed'; end if;
  if p.status in ('completado', 'cancelado') then raise exception 'the plan is closed'; end if;
  select coalesce(nullif(trim(full_name), ''), email) into actor from public.profiles where id = uid;
  if p_action = 'done' then
    if not (staff or p.responsible_id = uid) then raise exception 'not allowed'; end if;
    if s.done_at is not null then raise exception 'stage already fulfilled'; end if;
    update public.action_plan_steps set done_at = now(), done_by = uid, done_by_name = actor, done_note = note where id = s.id;
    label := 'Etapa cumplida, pendiente de verificación';
  elsif p_action = 'verify' then
    if not staff then raise exception 'only Risk verifies a stage'; end if;
    if s.done_at is null or s.verified_at is not null then raise exception 'stage is not waiting for verification'; end if;
    update public.action_plan_steps set verified_at = now(), verified_by = uid, verified_by_name = actor where id = s.id;
    label := 'Etapa verificada';
  elsif p_action = 'reject' then
    if not staff then raise exception 'only Risk verifies a stage'; end if;
    if s.done_at is null or s.verified_at is not null then raise exception 'stage is not waiting for verification'; end if;
    if note is null then raise exception 'note required'; end if;
    update public.action_plan_steps set done_at = null, done_by = null, done_by_name = null, done_note = null where id = s.id;
    label := 'Etapa devuelta';
  else
    raise exception 'unknown action';
  end if;
  msg := left(label || ': ' || left(s.description, 200) || coalesce(' — ' || note, ''), 2000);
  insert into public.action_plan_updates (plan_id, changed_by, changed_by_name, status, due_date, note) values (p.id, uid, actor, p.status, p.due_date, msg);
  insert into public.notifications (user_id, risk_id, kind, message)
    select u.user_id, p.risk_id, 'action_plan', left(msg, 500)
    from (select p.responsible_id as user_id where p_action <> 'done' union
          select x.user_id from public.organization_members x
            where p_action = 'done' and x.organization_id = p.organization_id and x.role::text in ('admin', 'analyst')) u
    where u.user_id <> uid;
end $$;
revoke all on function public.set_plan_step(uuid, text, text) from public, anon;
grant execute on function public.set_plan_step(uuid, text, text) to authenticated, service_role;

CREATE OR REPLACE FUNCTION public.update_action_plan(p_plan uuid, p_status text, p_note text, p_due date DEFAULT NULL::date)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare uid uuid := auth.uid(); p public.action_plans; is_admin boolean; actor text; new_status text; new_due date;
  note text := left(nullif(trim(coalesce(p_note, '')), ''), 2000);
begin
  if uid is null then raise exception 'not allowed'; end if;
  select * into p from public.action_plans where id = p_plan for update;
  if not found or p.organization_id is distinct from public.current_org_id() then raise exception 'not allowed'; end if;
  select (x.role::text in ('admin', 'analyst')) into is_admin from public.organization_members x where x.organization_id = p.organization_id and x.user_id = uid;
  if not found or not (is_admin or p.responsible_id = uid) then raise exception 'not allowed'; end if;
  if note is null then raise exception 'note required'; end if;
  new_status := coalesce(p_status, p.status);
  if new_status not in ('pendiente', 'en_curso', 'completado', 'cancelado') then raise exception 'unknown status'; end if;
  new_due := coalesce(p_due, p.due_date);
  -- Only Risk finishes a plan, and only when every stage has been verified.
  if new_status = 'completado' and p.status <> 'completado' then
    if not is_admin then raise exception 'only Risk can finish a plan'; end if;
    if exists (select 1 from public.action_plan_steps s where s.plan_id = p.id and s.verified_at is null) then
      raise exception 'verify every stage before finishing the plan';
    end if;
  end if;
  if not is_admin then
    if new_due <> p.due_date then raise exception 'only Risk can change the due date'; end if;
    if p.status in ('completado', 'cancelado') then raise exception 'only Risk can reopen a closed plan'; end if;
  end if;
  select coalesce(nullif(trim(full_name), ''), email) into actor from public.profiles where id = uid;
  update public.action_plans set status = new_status, due_date = new_due,
    completed_at = case when new_status <> 'completado' then null when p.status = 'completado' then completed_at else now() end
    where id = p.id;
  insert into public.action_plan_updates (plan_id, changed_by, changed_by_name, status, due_date, note) values (p.id, uid, actor, new_status, new_due, note);
  insert into public.notifications (user_id, risk_id, kind, message)
    select u.user_id, p.risk_id, 'action_plan',
      left(left(p.description, 150) || ' → ' || case new_status when 'pendiente' then 'Pendiente' when 'en_curso' then 'En curso' when 'completado' then 'Completado' else 'Cancelado' end || ': ' || note, 500)
    from (select p.responsible_id as user_id where is_admin union
          select x.user_id from public.organization_members x
            where x.organization_id = p.organization_id and x.role::text in ('admin', 'analyst')
              and new_status in ('completado', 'cancelado') and new_status <> p.status) u
    where u.user_id <> uid;
end $function$;

-- Editing a procedure: name, code, management unit and department. The id never changes; the code is only an anti-duplicate key.
-- When the unit or department changes and risks use the procedure, the administrator chooses: 'copy' creates a draft copy of
-- each of those risks in the destination department (the originals stay as they are), 'unlink' removes the procedure from them.
create function public.update_procedure(p_process uuid, p_fields jsonb, p_action text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); org uuid := public.current_org_id(); pr public.processes; r public.risks;
  nm text; cd text; ar uuid; un uuid; au uuid; moved boolean; dest text; newid uuid; n_copy integer := 0; n_unlink integer := 0;
  old_names text; new_names text; f jsonb := coalesce(p_fields, '{}'::jsonb);
begin
  if uid is null or org is null or not public.is_org_admin() then raise exception 'not allowed'; end if;
  if jsonb_typeof(f) <> 'object' then raise exception 'invalid input'; end if;
  select * into pr from public.processes where id = p_process and organization_id = org for update;
  if not found then raise exception 'not allowed'; end if;
  nm := left(trim(coalesce(f ->> 'name', pr.name)), 300);
  if nm = '' then raise exception 'name required'; end if;
  cd := case when f ? 'code' then left(public.clean_text(f ->> 'code'), 60) else pr.code end;
  ar := case when f ? 'area_id' then nullif(f ->> 'area_id', '')::uuid else pr.area_id end;
  un := case when f ? 'management_unit_id' then nullif(f ->> 'management_unit_id', '')::uuid else pr.management_unit_id end;
  if ar is not null then
    select a.management_unit_id into au from public.areas a where a.id = ar and a.organization_id = org;
    if not found then raise exception 'department not found in this organization'; end if;
    if au is not null then un := au; end if;
  end if;
  if un is not null and not exists (select 1 from public.management_units u where u.id = un and u.organization_id = org) then
    raise exception 'management unit not found in this organization';
  end if;
  if cd is not null and exists (select 1 from public.processes x where x.organization_id = org and x.code = cd and x.id <> pr.id) then
    raise exception 'code already used by another procedure';
  end if;
  moved := ar is distinct from pr.area_id or un is distinct from pr.management_unit_id;
  if moved and exists (select 1 from public.risk_processes l where l.process_id = pr.id) then
    dest := concat_ws(' / ', (select u.name from public.management_units u where u.id = un), (select a.name from public.areas a where a.id = ar));
    if p_action = 'copy' then
      if ar is null then raise exception 'choose the destination department to copy the risks'; end if;
      for r in select x.* from public.risks x join public.risk_processes l on l.risk_id = x.id
          where l.process_id = pr.id and x.archived_at is null and x.area_id is distinct from ar order by x.code loop
        insert into public.risks (organization_id, area_id, process_id, category_id, created_by, activity, risk, cause, consequence, probability, impacts, status,
            risk_type_id, event_type_id, factor_id, business_line_id, treatment, method_id)
          values (org, ar, pr.id, r.category_id, uid, r.activity, r.risk, r.cause, r.consequence, r.probability, r.impacts, 'borrador',
            r.risk_type_id, r.event_type_id, r.factor_id, r.business_line_id, r.treatment, r.method_id)
          returning id into newid;
        insert into public.risk_processes (risk_id, process_id) values (newid, pr.id) on conflict do nothing;
        insert into public.risk_controls (risk_id, control_id, cdc_f_saved, cdc_i_saved)
          select newid, k.control_id, k.cdc_f_saved, k.cdc_i_saved from public.risk_controls k where k.risk_id = r.id;
        n_copy := n_copy + 1;
      end loop;
    elsif p_action = 'unlink' then
      for r in select x.* from public.risks x join public.risk_processes l on l.risk_id = x.id where l.process_id = pr.id order by x.code loop
        select string_agg(concat_ws(' · ', p.code, p.name), ' | ' order by p.code, p.name, p.id) into old_names
          from public.risk_processes l join public.processes p on p.id = l.process_id where l.risk_id = r.id;
        delete from public.risk_processes where risk_id = r.id and process_id = pr.id;
        select string_agg(concat_ws(' · ', p.code, p.name), ' | ' order by p.code, p.name, p.id) into new_names
          from public.risk_processes l join public.processes p on p.id = l.process_id where l.risk_id = r.id;
        -- The history row is written by the risks trigger, like every other link change.
        perform set_config('app.force_history', '1', true);
        perform set_config('app.risk_control_changes', jsonb_build_object('risk', r.id, 'changes',
          jsonb_build_array(jsonb_build_object('field', 'process', 'old', old_names, 'new', new_names)))::text, true);
        update public.risks x set process_id = case when x.process_id = pr.id then null else x.process_id end,
          change_reason = left('Procedimiento ' || concat_ws(' · ', pr.code, pr.name) || ' trasladado a ' || coalesce(nullif(dest, ''), '—') || ': se quitó de este riesgo', 1000)
          where x.id = r.id;
        perform set_config('app.risk_control_changes', '', true);
        perform set_config('app.force_history', '', true);
        n_unlink := n_unlink + 1;
      end loop;
    else
      raise exception 'choose what to do with the linked risks';
    end if;
  end if;
  update public.processes set name = nm, code = cd, area_id = ar, management_unit_id = un,
    source_unit = case when un is not null then null else source_unit end where id = pr.id;
  return jsonb_build_object('copied', n_copy, 'unlinked', n_unlink, 'moved', moved);
end $$;
revoke all on function public.update_procedure(uuid, jsonb, text) from public, anon;
grant execute on function public.update_procedure(uuid, jsonb, text) to authenticated, service_role;

-- Access help by administrators: who sent a recovery email, issued a one-time link or created a user, and for whom.
create table public.access_actions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  target_email text not null,
  action text not null check (action in ('recovery_email', 'one_time_link', 'user_created')),
  created_by uuid not null,
  created_by_name text,
  created_at timestamptz not null default now()
);
create index access_actions_org_idx on public.access_actions (organization_id, created_at desc);
grant select on public.access_actions to authenticated;
grant all on public.access_actions to service_role;
alter table public.access_actions enable row level security;
create policy "admins read access actions" on public.access_actions for select to authenticated
  using (organization_id = (select public.current_org_id()) and (select public.is_org_admin()));

-- The email of a member of the caller's organization, for administrators only; records the action.
create function public.access_action(p_user uuid, p_action text) returns text
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); org uuid := public.current_org_id(); em text; who text;
begin
  if uid is null or org is null or not public.is_org_admin() then raise exception 'not allowed'; end if;
  if p_action not in ('recovery_email', 'one_time_link', 'user_created') then raise exception 'unknown action'; end if;
  select p.email into em from public.organization_members m join public.profiles p on p.id = m.user_id
    where m.organization_id = org and m.user_id = p_user;
  if em is null then raise exception 'user is not a member of this organization'; end if;
  select coalesce(nullif(trim(full_name), ''), email) into who from public.profiles where id = uid;
  insert into public.access_actions (organization_id, target_email, action, created_by, created_by_name) values (org, em, p_action, uid, who);
  return em;
end $$;
revoke all on function public.access_action(uuid, text) from public, anon;
grant execute on function public.access_action(uuid, text) to authenticated, service_role;
