-- Several methodologies: a risk may name the evaluation criteria (a company's scale set) it is rated with; null = the main one.
alter table public.risks add column method_id uuid references public.companies(id);
create index risks_method_idx on public.risks (method_id) where method_id is not null;

create function public.risk_scale(_org uuid, _unit uuid, _method uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select s.config from public.scale_sets s where _method is not null and s.organization_id = _org and s.company_id = _method),
    public.risk_scale(_org, _unit))
$$;
revoke all on function public.risk_scale(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.risk_scale(uuid, uuid, uuid) to service_role;

-- The main methodology is the one risks use unless they name another.
create function public.set_default_company(p_company uuid) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); org uuid := public.current_org_id(); c public.companies; cfg jsonb; who text;
begin
  if uid is null or org is null or not public.is_org_admin() then raise exception 'not allowed'; end if;
  select * into c from public.companies where id = p_company and organization_id = org for update;
  if not found then raise exception 'not allowed'; end if;
  if c.is_default then return; end if;
  select config into cfg from public.scale_sets where company_id = c.id;
  if cfg is null then raise exception 'this methodology has no scales'; end if;
  select coalesce(nullif(trim(full_name), ''), email) into who from public.profiles where id = uid;
  update public.companies set is_default = false where organization_id = org and is_default;
  update public.companies set is_default = true, active = true where id = c.id;
  insert into public.scale_set_changes (organization_id, company_id, changed_by, changed_by_name, note, before, after)
    values (org, c.id, uid, who, 'Marcada como metodología principal', cfg, cfg);
end $$;
revoke all on function public.set_default_company(uuid) from public, anon;
grant execute on function public.set_default_company(uuid) to authenticated, service_role;

-- Monthly report of the owner's matrix ("reporte mensual de eventos o de ausencia de eventos").
create table public.matrix_updates (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  area_id uuid references public.areas(id) on delete set null,
  management_unit_id uuid references public.management_units(id) on delete set null,
  area_name text,
  unit_name text,
  period date not null,
  submitted_by uuid not null,
  submitted_by_name text,
  note text,
  risk_ids uuid[] not null default '{}',
  total_risks integer not null default 0,
  created_at timestamptz not null default now()
);
create index matrix_updates_org_idx on public.matrix_updates (organization_id, created_at desc);
create index matrix_updates_area_idx on public.matrix_updates (area_id);
create index matrix_updates_unit_idx on public.matrix_updates (management_unit_id);
grant select on public.matrix_updates to authenticated;
grant all on public.matrix_updates to service_role;
alter table public.matrix_updates enable row level security;
create policy "read matrix updates" on public.matrix_updates for select to authenticated
  using (organization_id = (select public.current_org_id())
    and ((select public.is_org_staff()) or submitted_by = (select auth.uid()) or area_id = (select public.user_area_id())));

alter table public.notifications add column matrix_update_id uuid references public.matrix_updates(id) on delete cascade;
create index notifications_matrix_update_idx on public.notifications (matrix_update_id);

CREATE OR REPLACE FUNCTION public.save_risk(p_risk uuid DEFAULT NULL::uuid, p_fields jsonb DEFAULT '{}'::jsonb, p_controls jsonb DEFAULT '[]'::jsonb, p_status risk_status DEFAULT NULL::risk_status, p_reason text DEFAULT NULL::text, p_clear_review boolean DEFAULT false)
 RETURNS TABLE(id uuid, code integer)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
declare
  v_uid uuid := auth.uid();
  v_org uuid := public.current_org_id();
  v_adm boolean := public.is_org_staff();
  v_uarea uuid := public.user_area_id();
  v_creating boolean := p_risk is null;
  v_r public.risks;
  v_f jsonb;
  v_rid uuid;
  v_st public.risk_status;
  v_area uuid;
  v_proc uuid;
  v_cat uuid;
  v_prob integer;
  v_imp jsonb;
  v_reason text := nullif(trim(coalesce(p_reason, '')), '');
  v_c jsonb;
  v_oc public.controls;
  v_cid uuid;
  v_keep uuid[] := '{}';
  v_changes jsonb := '[]'::jsonb;
  v_ext text;
  v_force text := coalesce(current_setting('app.force_history',true),'');
  -- Set by submit_matrix_update: an owner changes any risk of their department, with a reason.
  v_mu boolean := coalesce(current_setting('app.matrix_update',true),'') = '1';
  v_method uuid;
begin
  if v_uid is null or v_org is null then raise exception 'not allowed'; end if;
  p_fields := coalesce(p_fields, '{}'::jsonb);
  p_controls := coalesce(p_controls, '[]'::jsonb);
  if jsonb_typeof(p_fields) <> 'object' or jsonb_typeof(p_controls) <> 'array' or jsonb_array_length(p_controls) > 100 then
    raise exception 'invalid input';
  end if;

  if v_creating then
    v_f := jsonb_build_object('activity', '', 'risk', '', 'cause', '', 'consequence', '', 'probability', 1, 'impacts', '{}'::jsonb) || p_fields;
  else
    select x.* into v_r from public.risks x where x.id = p_risk and x.organization_id = v_org for update;
    if not found then raise exception 'not allowed'; end if;
    -- Same as the update policy: owners edit only drafts in their own area.
    if not v_adm and not (v_uarea is not null and v_r.area_id = v_uarea and (v_r.status = 'borrador' or v_mu)) then
      raise exception 'not allowed';
    end if;
    -- Taken by another analyst: only that analyst or an administrator may change it.
    if v_adm and not public.is_org_admin() and v_r.assigned_to is not null and v_r.assigned_to <> v_uid then
      raise exception 'taken by %', coalesce(v_r.assigned_name, '—');
    end if;
    v_f := to_jsonb(v_r) || p_fields;
    v_rid := v_r.id;
  end if;

  v_area := nullif(v_f ->> 'area_id', '')::uuid;
  v_proc := case when p_fields ? 'process_ids' then null else nullif(v_f ->> 'process_id', '')::uuid end;
  v_cat := nullif(v_f ->> 'category_id', '')::uuid;
  v_prob := (v_f ->> 'probability')::integer;
  v_imp := coalesce(v_f -> 'impacts', '{}'::jsonb);
  v_st := coalesce(p_status, case when v_creating then 'borrador'::public.risk_status else v_r.status end);

  if v_area is null or not exists (select 1 from public.areas a where a.id = v_area and a.organization_id = v_org) then
    raise exception 'area not found in this organization';
  end if;
  if v_proc is not null and not exists (select 1 from public.processes p where p.id = v_proc and p.organization_id = v_org) then
    raise exception 'process not found in this organization';
  end if;
  if v_cat is not null and not exists (select 1 from public.risk_categories c where c.id = v_cat and c.organization_id = v_org) then
    raise exception 'category not found in this organization';
  end if;
  if v_prob is null or v_prob not between 1 and 5 then raise exception 'invalid probability'; end if;
  if jsonb_typeof(v_imp) <> 'object' or exists (
      select 1 from jsonb_each(v_imp) e where jsonb_typeof(e.value) <> 'number' or (e.value #>> '{}')::numeric not between 0 and 5) then
    raise exception 'invalid impacts';
  end if;
  -- 0 is "No aplica"; a risk leaves draft only with at least one dimension rated.
  if v_st <> 'borrador' and not exists (select 1 from jsonb_each(v_imp) e where (e.value #>> '{}')::numeric > 0) then
    raise exception 'rate at least one impact dimension';
  end if;
  -- The evaluation criteria (a company's scale set). Null = the main one, so those risks follow whichever is the main one.
  v_method := nullif(v_f ->> 'method_id', '')::uuid;
  if v_method is not null and not exists (select 1 from public.companies c where c.id = v_method and c.organization_id = v_org) then
    raise exception 'evaluation criteria not found in this organization';
  end if;
  if v_method is not null and exists (select 1 from public.companies c where c.id = v_method and c.is_default) then v_method := null; end if;
  v_ext := left(nullif(trim(coalesce(v_f ->> 'external_code', '')), ''), 60);
  if v_ext is not null and exists (select 1 from public.risks x where x.organization_id = v_org and x.external_code = v_ext and x.id is distinct from v_rid) then
    raise exception 'bank code already used by another risk';
  end if;
  if nullif(v_f ->> 'treatment', '') is not null and (v_f ->> 'treatment') not in ('evitar', 'mitigar', 'compartir', 'aceptar') then
    raise exception 'invalid treatment';
  end if;
  if not v_adm then
    if v_uarea is null or v_area <> v_uarea or v_st not in ('borrador', 'enviado') or coalesce(p_clear_review, false) then
      raise exception 'not allowed';
    end if;
  end if;

  if v_creating then
    insert into public.risks (organization_id, area_id, process_id, category_id, created_by, activity, risk, cause, consequence, probability, impacts, status,
        risk_type_id, management_unit_id, event_type_id, factor_id, business_line_id, treatment, external_code, method_id)
      values (v_org, v_area, v_proc, v_cat, v_uid, left(coalesce(v_f ->> 'activity', ''), 2000), left(coalesce(v_f ->> 'risk', ''), 2000),
        left(coalesce(v_f ->> 'cause', ''), 2000), left(coalesce(v_f ->> 'consequence', ''), 2000), v_prob, v_imp, 'borrador',
        nullif(v_f ->> 'risk_type_id', '')::uuid, nullif(v_f ->> 'management_unit_id', '')::uuid, nullif(v_f ->> 'event_type_id', '')::uuid,
        nullif(v_f ->> 'factor_id', '')::uuid, nullif(v_f ->> 'business_line_id', '')::uuid, nullif(v_f ->> 'treatment', ''), v_ext, v_method)
      returning risks.id into v_rid;
  end if;

  if p_fields ? 'process_ids' then
    v_changes := v_changes || public.sync_risk_processes(v_rid, p_fields -> 'process_ids');
  elsif p_fields ? 'process_id' then
    v_changes := v_changes || public.sync_risk_processes(v_rid, case when v_proc is null then '[]'::jsonb else jsonb_build_array(v_proc) end);
  end if;

  -- Controls are a catalog: an item with an id links that control, an item without one creates it (save_control) and links it.
  for v_c in select t.value from jsonb_array_elements(p_controls) t loop
    v_cid := nullif(v_c ->> 'id', '')::uuid;
    if v_cid is null then
      if trim(coalesce(v_c ->> 'name', '')) = '' then continue; end if;
      v_cid := public.save_control(null, v_c - 'id', null);
    end if;
    select k.* into v_oc from public.controls k where k.id = v_cid and k.organization_id = v_org;
    if not found then raise exception 'control not found'; end if;
    if not exists (select 1 from public.risk_controls l where l.risk_id = v_rid and l.control_id = v_cid) then
      if not v_oc.active then raise exception 'control is inactive'; end if;
      insert into public.risk_controls (risk_id, control_id) values (v_rid, v_cid);
      v_changes := v_changes || jsonb_build_array(jsonb_build_object('field', 'control', 'old', null,
        'new', jsonb_build_object('code', v_oc.code, 'name', v_oc.name)));
    end if;
    v_keep := v_keep || v_cid;
  end loop;

  -- Unlinking removes only the link; the control stays in the catalog.
  if not v_creating then
    for v_oc in select k.* from public.risk_controls l join public.controls k on k.id = l.control_id
        where l.risk_id = v_rid and l.control_id <> all (v_keep) order by k.created_at, k.id loop
      v_changes := v_changes || jsonb_build_array(jsonb_build_object('field', 'control',
        'old', jsonb_build_object('code', v_oc.code, 'name', v_oc.name), 'new', null));
    end loop;
    delete from public.risk_controls l where l.risk_id = v_rid and l.control_id <> all (v_keep);
  end if;

  if v_creating then
    if v_st <> 'borrador' then
      update public.risks x set status = v_st, change_reason = left(v_reason, 1000) where x.id = v_rid;
    end if;
  else
    -- log_risk_change reads the control changes from this transaction-local setting and writes the history row.
    if exists(select 1 from jsonb_array_elements(v_changes) d where d ->> 'field'='process') then
      perform set_config('app.force_history','1',true);
    end if;
    perform set_config('app.risk_control_changes', jsonb_build_object('risk', v_rid, 'changes', v_changes)::text, true);
    update public.risks x set
      area_id = v_area, process_id = v_proc, category_id = v_cat,
      activity = left(coalesce(v_f ->> 'activity', ''), 2000), risk = left(coalesce(v_f ->> 'risk', ''), 2000),
      cause = left(coalesce(v_f ->> 'cause', ''), 2000), consequence = left(coalesce(v_f ->> 'consequence', ''), 2000),
      probability = v_prob, impacts = v_imp, status = v_st,
      risk_type_id = nullif(v_f ->> 'risk_type_id', '')::uuid, management_unit_id = nullif(v_f ->> 'management_unit_id', '')::uuid,
      event_type_id = nullif(v_f ->> 'event_type_id', '')::uuid, factor_id = nullif(v_f ->> 'factor_id', '')::uuid,
      business_line_id = nullif(v_f ->> 'business_line_id', '')::uuid, treatment = nullif(v_f ->> 'treatment', ''), external_code = v_ext, method_id = v_method,
      needs_review = case when coalesce(p_clear_review, false) then false else x.needs_review end,
      change_reason = left(v_reason, 1000)
      where x.id = v_rid;
    perform set_config('app.risk_control_changes', '', true);
    perform set_config('app.force_history',v_force,true);
  end if;

  return query select x.id, x.code from public.risks x where x.id = v_rid;
end $function$;

CREATE OR REPLACE FUNCTION public.log_risk_change()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  uid uuid := auth.uid();
  parts text[] := '{}';
  det jsonb := '[]'::jsonb;
  reason text := nullif(trim(coalesce(new.change_reason, '')), '');
  adm boolean;
  staff boolean;
  assign_ok boolean;
  atext text;
  needs boolean;
  validated boolean;
  cfg jsonb;
  snap jsonb;
  who text;
  ic record;
  o numeric;
  n numeric;
  -- Set by import_matrix, undo_matrix_import and use_calculated_coverage for their own transaction.
  force boolean := coalesce(current_setting('app.force_history', true), '') = '1';
  imp boolean := coalesce(current_setting('app.matrix_import', true), '') = '1';
  -- Set by submit_matrix_update: the owner's monthly report changes risks of their department, each with a reason.
  mu boolean := coalesce(current_setting('app.matrix_update', true), '') = '1';
begin
  new.change_reason := null;
  if tg_op = 'INSERT' then
    new.archived_at := null; new.archive_reason := null; new.merged_into := null;
    return new;
  end if;
  if uid is null then return new; end if;
  -- Catalog maintenance (a department moved to another management unit) is not a change to the risk itself.
  if coalesce(current_setting('app.catalog_sync', true), '') = '1' then return new; end if;
  new.created_by := old.created_by;
  new.code := old.code;

  if new.area_id is distinct from old.area_id then
    parts := parts || 'Área'::text;
    det := det || jsonb_build_object('field', 'area',
      'old', (select a.name from public.areas a where a.id = old.area_id and a.organization_id = old.organization_id),
      'new', (select a.name from public.areas a where a.id = new.area_id and a.organization_id = old.organization_id));
  end if;
  if new.category_id is distinct from old.category_id then
    parts := parts || 'Categoría'::text;
    det := det || jsonb_build_object('field', 'category',
      'old', (select c.name from public.risk_categories c where c.id = old.category_id and c.organization_id = old.organization_id),
      'new', (select c.name from public.risk_categories c where c.id = new.category_id and c.organization_id = old.organization_id));
  end if;
  if new.management_unit_id is distinct from old.management_unit_id then
    parts := parts || 'Gerencia'::text;
    det := det || jsonb_build_object('field', 'management_unit',
      'old', (select u.name from public.management_units u where u.id = old.management_unit_id),
      'new', (select u.name from public.management_units u where u.id = new.management_unit_id));
  end if;
  if new.risk_type_id is distinct from old.risk_type_id then
    parts := parts || 'Tipo de riesgo'::text;
    det := det || jsonb_build_object('field', 'risk_type',
      'old', (select x.name from public.risk_types x where x.id = old.risk_type_id),
      'new', (select x.name from public.risk_types x where x.id = new.risk_type_id));
  end if;
  if new.event_type_id is distinct from old.event_type_id then
    parts := parts || 'Tipo de evento'::text;
    det := det || jsonb_build_object('field', 'event_type',
      'old', (select x.code || ' ' || x.name from public.event_types x where x.id = old.event_type_id),
      'new', (select x.code || ' ' || x.name from public.event_types x where x.id = new.event_type_id));
  end if;
  if new.factor_id is distinct from old.factor_id then
    parts := parts || 'Factor de riesgo'::text;
    det := det || jsonb_build_object('field', 'factor',
      'old', (select x.name from public.risk_factors x where x.id = old.factor_id),
      'new', (select x.name from public.risk_factors x where x.id = new.factor_id));
  end if;
  if new.business_line_id is distinct from old.business_line_id then
    parts := parts || 'Línea de negocio'::text;
    det := det || jsonb_build_object('field', 'business_line',
      'old', (select x.name from public.business_lines x where x.id = old.business_line_id),
      'new', (select x.name from public.business_lines x where x.id = new.business_line_id));
  end if;
  if new.treatment is distinct from old.treatment then
    parts := parts || 'Tratamiento'::text;
    det := det || jsonb_build_object('field', 'treatment', 'old', old.treatment, 'new', new.treatment);
  end if;
  if new.method_id is distinct from old.method_id then
    parts := parts || 'Criterio de evaluación'::text;
    det := det || jsonb_build_object('field', 'method',
      'old', (select c.name from public.companies c where c.organization_id = old.organization_id and (c.id = old.method_id or (old.method_id is null and c.is_default))),
      'new', (select c.name from public.companies c where c.organization_id = old.organization_id and (c.id = new.method_id or (new.method_id is null and c.is_default))));
  end if;
  if new.external_code is distinct from old.external_code then
    parts := parts || 'Código del banco'::text;
    det := det || jsonb_build_object('field', 'external_code', 'old', old.external_code, 'new', new.external_code);
  end if;
  if new.import_source is distinct from old.import_source then
    parts := parts || 'Datos de la matriz original'::text;
    det := det || jsonb_build_object('field', 'import_source');
  end if;
  if new.activity is distinct from old.activity then
    parts := parts || 'Actividad'::text;
    det := det || jsonb_build_object('field', 'activity', 'old', left(old.activity, 300), 'new', left(new.activity, 300));
  end if;
  if new.risk is distinct from old.risk then
    parts := parts || 'Riesgo'::text;
    det := det || jsonb_build_object('field', 'risk', 'old', left(old.risk, 300), 'new', left(new.risk, 300));
  end if;
  if new.cause is distinct from old.cause then
    parts := parts || 'Causa'::text;
    det := det || jsonb_build_object('field', 'cause', 'old', left(old.cause, 300), 'new', left(new.cause, 300));
  end if;
  if new.consequence is distinct from old.consequence then
    parts := parts || 'Consecuencia'::text;
    det := det || jsonb_build_object('field', 'consequence', 'old', left(old.consequence, 300), 'new', left(new.consequence, 300));
  end if;
  if new.probability is distinct from old.probability then
    parts := parts || ('Probabilidad: ' || old.probability || ' → ' || new.probability);
    det := det || jsonb_build_object('field', 'probability', 'old', old.probability, 'new', new.probability);
  end if;
  if new.impacts is distinct from old.impacts then
    parts := parts || 'Impacto'::text;
    -- The dimensions of the company's scale set; 0 is "No aplica".
    for ic in select d.value ->> 'id' as id, d.value -> 'name' as name
        from jsonb_array_elements(coalesce(public.risk_scale(old.organization_id, new.management_unit_id, new.method_id) -> 'dimensions', '[]'::jsonb)) with ordinality d(value, pos) order by d.pos loop
      o := case when jsonb_typeof(old.impacts -> ic.id) = 'number' then (old.impacts ->> ic.id)::numeric else 0 end;
      n := case when jsonb_typeof(new.impacts -> ic.id) = 'number' then (new.impacts ->> ic.id)::numeric else 0 end;
      if o <> n then
        det := det || jsonb_build_object('field', 'impact', 'label', ic.name, 'old', o, 'new', n);
      end if;
    end loop;
  end if;
  if new.status is distinct from old.status then
    parts := parts || ('Estado: ' || old.status || ' → ' || new.status);
    det := det || jsonb_build_object('field', 'status', 'old', old.status, 'new', new.status);
  end if;
  if new.archived_at is distinct from old.archived_at then
    parts := parts || (case when new.archived_at is null then 'Restaurado' else 'Archivado' end)::text;
    det := det || jsonb_build_object('field', 'archived', 'old', old.archived_at is not null, 'new', new.archived_at is not null);
  end if;
  if new.archive_reason is distinct from old.archive_reason or new.merged_into is distinct from old.merged_into then
    if new.archive_reason is not null then parts := parts || ('Motivo: ' || new.archive_reason); end if;
    det := det || jsonb_build_object('field', 'archive_reason', 'old', old.archive_reason, 'new', new.archive_reason,
      'merged_old', (select 'R' || x.code from public.risks x where x.id = old.merged_into),
      'merged_new', (select 'R' || x.code from public.risks x where x.id = new.merged_into));
  end if;

  -- Control changes are handed over by save_risk, the only way controls change, for this risk and this transaction only.
  cfg := nullif(current_setting('app.risk_control_changes', true), '')::jsonb;
  if cfg is not null and cfg ->> 'risk' = old.id::text and jsonb_typeof(cfg -> 'changes') = 'array' and jsonb_array_length(cfg -> 'changes') > 0 then
    parts := parts || 'Controles'::text;
    det := det || (cfg -> 'changes');
  end if;

  adm := public.is_org_admin();
  staff := adm or public.is_org_staff();
  select coalesce(nullif(trim(p.full_name), ''), p.email) into who from public.profiles p where p.id = uid;
  -- The assignee changes only through take_item / assign_item, or below when an analyst acts on an unassigned risk.
  assign_ok := coalesce(current_setting('app.assign_item', true), '') = '1';
  if not assign_ok then
    new.assigned_to := old.assigned_to; new.assigned_at := old.assigned_at; new.assigned_name := old.assigned_name;
  end if;
  if new.archived_at is distinct from old.archived_at and not staff then
    raise exception 'only Risk can archive risks';
  end if;
  needs := (staff and (old.status <> 'borrador' or old.created_by <> uid)) or mu;
  validated := new.status = 'validado' and old.status <> 'validado';
  if staff and not adm and not assign_ok and (cardinality(parts) > 0 or (old.needs_review and not new.needs_review)) then
    if old.assigned_to is not null and old.assigned_to <> uid then
      raise exception 'taken by %', coalesce(old.assigned_name, '—');
    end if;
    if old.assigned_to is null and (needs or validated or (old.needs_review and not new.needs_review)) then
      new.assigned_to := uid; new.assigned_at := now(); new.assigned_name := who;
    end if;
  end if;
  if needs and cardinality(parts) > 0 and reason is null then
    raise exception 'change reason required';
  end if;
  if new.assigned_to is distinct from old.assigned_to then
    atext := public.assign_text(old.assigned_name, new.assigned_name, who, new.assigned_to = uid);
    parts := parts || atext;
    det := det || jsonb_build_object('field', 'assigned', 'old', old.assigned_name, 'new', new.assigned_name, 'by', who);
    if new.assigned_to is not null then
      perform public.item_taken('risk', old.id, new.assigned_to, new.assigned_name);
    end if;
  end if;
  -- A submitted risk alerts the analyst who has it, or all Risk staff when nobody does.
  if new.status = 'enviado' and old.status = 'borrador' and not imp and not mu then
    insert into public.notifications (user_id, risk_id, kind, message)
      select x.u, old.id, 'submitted', left(new.risk, 300)
      from (select new.assigned_to as u where new.assigned_to is not null
            union
            select m.user_id from public.organization_members m
              where new.assigned_to is null and m.organization_id = old.organization_id and m.role::text in ('admin', 'analyst')) x
      where x.u <> uid;
  end if;
  if (needs and reason is not null and (not mu or cardinality(parts) > 0)) or validated or atext is not null or (force and cardinality(parts) > 0) then
    if validated then
      -- The valuation is frozen with the method data it used: the company's scale set, the ratings and the controls' criteria.
      snap := jsonb_build_object(
        'method', 'bank-1',
        'scale', public.risk_scale(old.organization_id, new.management_unit_id, new.method_id),
        'probability', new.probability,
        'impacts', new.impacts,
        'controls', coalesce((select jsonb_agg(jsonb_build_object('code', c.code, 'name', c.name, 'active', c.active, 'd_responsable', c.d_responsable, 'd_mejora', c.d_mejora, 'd_finalidad', c.d_finalidad, 'd_ejecucion', c.d_ejecucion, 'd_frecuencia', c.d_frecuencia, 'd_evidencia', c.d_evidencia, 'e_eventos', c.e_eventos, 'e_diseno', c.e_diseno, 'e_evidencia', c.e_evidencia, 'mit_probability', c.mit_probability, 'mit_impact', c.mit_impact)
            -- The coverage actually used: a link's saved value replaces the calculated one.
            || jsonb_strip_nulls(jsonb_build_object('cdc_f_saved', k.cdc_f_saved, 'cdc_i_saved', k.cdc_i_saved)) order by c.created_at, c.id)
          from public.risk_controls k join public.controls c on c.id = k.control_id where k.risk_id = old.id), '[]'::jsonb));
    end if;
    insert into public.risk_changes (risk_id, changed_by, changed_by_name, reason, summary, details, snapshot)
      values (old.id, uid, who, left(coalesce(reason, case when validated then 'Validado' end, atext, 'Cambio'), 1000), array_to_string(parts, ', '), det, snap);
  end if;
  return new;
end $function$;

-- One call sends the whole report: every change with its reason, the changed risks left waiting for Risk ('enviado'),
-- one alert for Risk staff and one for the owner. Nothing is saved when any change is refused.
create function public.submit_matrix_update(p_period date, p_changes jsonb default '[]'::jsonb, p_note text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); org uuid := public.current_org_id(); m public.organization_members; a public.areas; r public.risks;
  un text; who text; c jsonb; rid uuid; why text; ctl jsonb; ids uuid[] := '{}'; mid uuid; msg text;
  per date := date_trunc('month', coalesce(p_period, current_date))::date;
  note text := left(nullif(trim(coalesce(p_note, '')), ''), 2000);
begin
  if uid is null or org is null then raise exception 'not allowed'; end if;
  select * into m from public.organization_members where organization_id = org and user_id = uid;
  if not found or m.role::text <> 'owner' then raise exception 'only process owners send the monthly report'; end if;
  if m.area_id is null then raise exception 'your user has no department'; end if;
  if per > current_date then raise exception 'the month has not started yet'; end if;
  select * into a from public.areas where id = m.area_id and organization_id = org;
  if not found then raise exception 'not allowed'; end if;
  select u.name into un from public.management_units u where u.id = a.management_unit_id;
  p_changes := coalesce(p_changes, '[]'::jsonb);
  if jsonb_typeof(p_changes) <> 'array' or jsonb_array_length(p_changes) > 500 then raise exception 'invalid input'; end if;

  perform set_config('app.matrix_update', '1', true);
  for c in select t.value from jsonb_array_elements(p_changes) t loop
    rid := nullif(c ->> 'risk', '')::uuid;
    why := nullif(trim(coalesce(c ->> 'reason', '')), '');
    if why is null then raise exception 'change reason required'; end if;
    if rid is null or rid = any (ids) then raise exception 'invalid input'; end if;
    select * into r from public.risks x where x.id = rid and x.organization_id = org;
    if not found or r.area_id is distinct from m.area_id or r.archived_at is not null then raise exception 'not allowed'; end if;
    -- Without a list of controls the risk keeps the ones it has.
    ctl := case when jsonb_typeof(c -> 'controls') = 'array' then c -> 'controls'
      else coalesce((select jsonb_agg(jsonb_build_object('id', k.control_id)) from public.risk_controls k where k.risk_id = rid), '[]'::jsonb) end;
    perform public.save_risk(rid, coalesce(c -> 'fields', '{}'::jsonb), ctl, 'enviado'::public.risk_status,
      left('Reporte mensual ' || to_char(per, 'MM/YYYY') || ': ' || why, 1000), false);
    ids := ids || rid;
  end loop;
  perform set_config('app.matrix_update', '', true);

  select coalesce(nullif(trim(full_name), ''), email) into who from public.profiles where id = uid;
  insert into public.matrix_updates (organization_id, area_id, management_unit_id, area_name, unit_name, period, submitted_by, submitted_by_name, note, risk_ids, total_risks)
    values (org, a.id, a.management_unit_id, a.name, un, per, uid, who, note, ids,
      (select count(*) from public.risks x where x.organization_id = org and x.area_id = a.id and x.archived_at is null))
    returning id into mid;
  msg := left('Actualización de Matriz de Riesgos de ' || concat_ws(' / ', un, a.name) || ' · ' || to_char(per, 'MM/YYYY'), 480);
  insert into public.notifications (user_id, kind, message, matrix_update_id)
    select x.user_id, 'matrix_update', msg, mid from public.organization_members x
      where x.organization_id = org and x.role::text in ('admin', 'analyst') and x.user_id <> uid;
  insert into public.notifications (user_id, kind, message, matrix_update_id) values (uid, 'matrix_update_sent', msg || ' — Enviado', mid);
  return mid;
end $$;
revoke all on function public.submit_matrix_update(date, jsonb, text) from public, anon;
grant execute on function public.submit_matrix_update(date, jsonb, text) to authenticated, service_role;
