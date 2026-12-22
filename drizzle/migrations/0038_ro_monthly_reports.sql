-- PRISMA phase 3 (RF-01, 02, 03, 05, 06, 08, 09): the monthly report of operational risk events.
-- One package per person and month: every risk declared PT (nothing happened) or OC (one or more events), the event data, the
-- proposed change to the risk, and the progress of its action plans. Nothing official changes until Risk approves the whole
-- package, in one transaction. The earlier "matrix update" (matrix_updates) keeps working beside it.

-- ===== tables =====
create table public.ro_periods (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  period date not null check (extract(day from period) = 1),
  open boolean not null default false,
  changed_by uuid, changed_by_name text, changed_at timestamptz not null default now(),
  primary key (organization_id, period)
);
create table public.ro_reporting_units (
  organization_id uuid not null default public.current_org_id() references public.organizations(id) on delete cascade,
  user_id uuid not null,
  management_unit_id uuid not null references public.management_units(id) on delete cascade,
  created_by uuid default auth.uid(), created_at timestamptz not null default now(),
  primary key (user_id, management_unit_id)
);
comment on table public.ro_reporting_units is 'Lets a person report for a whole management unit. It widens the monthly report only, not access to the matrix.';
create index ro_reporting_units_org_idx on public.ro_reporting_units (organization_id);

create table public.ro_reports (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  period date not null check (extract(day from period) = 1),
  user_id uuid not null, user_name text,
  area_id uuid references public.areas(id) on delete set null, area_name text,
  management_unit_id uuid references public.management_units(id) on delete set null, unit_name text,
  whole_unit boolean not null default false,
  status text not null default 'draft' check (status in ('draft', 'submitted', 'review', 'returned', 'approved')),
  -- Sent while reception was closed. Never cleared by a later correction.
  late boolean not null default false, late_at timestamptz,
  first_submitted_at timestamptz, submitted_at timestamptz,
  reviewer_id uuid, reviewer_name text, review_note text,
  approved_at timestamptz, approved_by uuid, approved_by_name text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (organization_id, period, user_id)
);
create index ro_reports_user_idx on public.ro_reports (user_id);

create table public.ro_items (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.ro_reports(id) on delete cascade,
  risk_id uuid not null references public.risks(id) on delete cascade,
  -- The official risk as it was when the report started (or was last compared), with its valuation.
  base jsonb not null, base_hash text not null,
  declaration text check (declaration in ('PT', 'OC')),
  events jsonb not null default '[]'::jsonb check (jsonb_typeof(events) = 'array'),
  disposition text check (disposition in ('keep', 'update', 'new')),
  -- The owner's explicit statement that the risk stays as it is.
  no_changes_confirmed boolean not null default false,
  proposal jsonb, justification text, note text,
  review text not null default 'pending' check (review in ('pending', 'accepted', 'correction')),
  review_note text, reviewed_by_name text, reviewed_at timestamptz,
  -- The analyst's statement that they checked whether the risk needs changes; required to accept an OC.
  change_checked boolean not null default false,
  result_risk_id uuid references public.risks(id) on delete set null,
  rev integer not null default 1,
  updated_at timestamptz not null default now(),
  unique (report_id, risk_id),
  check (declaration = 'OC' or (events = '[]'::jsonb and disposition is null and proposal is null))
);
create index ro_items_risk_idx on public.ro_items (risk_id);

create table public.ro_report_plans (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.ro_reports(id) on delete cascade,
  plan_id uuid not null references public.action_plans(id) on delete cascade,
  base jsonb not null,
  note text, status text not null check (status in ('pendiente', 'en_curso', 'completado')),
  rev integer not null default 1, updated_at timestamptz not null default now(),
  unique (report_id, plan_id)
);
create index ro_report_plans_plan_idx on public.ro_report_plans (plan_id);

create table public.ro_report_log (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  report_id uuid, item_id uuid, period date,
  action text not null, note text, actor uuid, actor_name text,
  created_at timestamptz not null default now()
);
create index ro_report_log_report_idx on public.ro_report_log (report_id, id);
create index ro_report_log_org_idx on public.ro_report_log (organization_id, id);

create table public.ro_sequences (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  year integer not null, class text not null check (class in ('OC', 'PT')), last integer not null default 0 check (last between 0 and 9999),
  primary key (organization_id, year, class)
);
-- One final declaration per risk and month, whoever reports it.
create table public.ro_finalized_risks (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  period date not null, risk_id uuid not null references public.risks(id) on delete restrict,
  report_id uuid not null references public.ro_reports(id) on delete restrict,
  primary key (organization_id, period, risk_id)
);
create index ro_finalized_risks_risk_idx on public.ro_finalized_risks (risk_id);
-- The event database (BDD RO): one row per event (OC) or per risk without events (PT). `data` is a photograph and never changes.
create table public.ro_records (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  code text not null check (code ~ '^(OC|PT)[0-9]{10}$'), class text not null check (class in ('OC', 'PT')), period date not null,
  report_id uuid not null references public.ro_reports(id) on delete restrict, item_id uuid not null references public.ro_items(id) on delete restrict,
  source_risk_id uuid not null references public.risks(id) on delete restrict, risk_id uuid not null references public.risks(id) on delete restrict,
  event_id uuid references public.events(id) on delete restrict,
  reported_by uuid not null, area_id uuid, management_unit_id uuid,
  currency text, gross numeric(18, 2), recovered_cover numeric(18, 2), recovered_other numeric(18, 2), net numeric(18, 2),
  data jsonb not null,
  validated_by uuid not null, validated_by_name text, validated_at timestamptz not null default now(),
  unique (organization_id, code)
);
create unique index ro_records_event_key on public.ro_records (event_id) where event_id is not null;
create index ro_records_org_period_idx on public.ro_records (organization_id, period, class);
create index ro_records_risk_idx on public.ro_records (risk_id);
create index ro_records_source_idx on public.ro_records (source_risk_id);
create index ro_records_report_idx on public.ro_records (report_id);
create index ro_records_item_idx on public.ro_records (item_id);

-- A plan keeps its first risk (action_plans.risk_id) and may serve others too.
create table public.ro_plan_links (
  plan_id uuid not null references public.action_plans(id) on delete cascade,
  risk_id uuid not null references public.risks(id) on delete cascade,
  created_by uuid, created_at timestamptz not null default now(),
  primary key (plan_id, risk_id)
);
create index ro_plan_links_risk_idx on public.ro_plan_links (risk_id);

alter table public.notifications add column ro_report_id uuid references public.ro_reports(id) on delete cascade;
create index notifications_ro_report_idx on public.notifications (ro_report_id) where ro_report_id is not null;

-- ===== official valuation, computed here =====
-- The same method as src/lib/scoring.ts (scoreRisk); src/test/ro-report.test.ts and the database tests compare both.
create or replace function public.ro_score(_scale jsonb, _probability integer, _impacts jsonb, _controls jsonb) returns jsonb language plpgsql immutable set search_path = public as $$
declare p integer := least(5, greatest(1, _probability)); d jsonb; c jsonb; k jsonb; lvl integer; pts numeric := 0; w numeric := 0; sev numeric; pp numeric;
  des numeric; exe numeric; f numeric; i numeric; sf numeric := 0; nf integer := 0; si numeric := 0; ni integer := 0; rp numeric; rs numeric; sl integer; rpl integer; rsl integer;
begin
  if _scale is null then return null; end if;
  for d in select x from jsonb_array_elements(_scale -> 'dimensions') x loop
    lvl := round(coalesce((_impacts ->> (d ->> 'id'))::numeric, 0));
    if not coalesce((d ->> 'active')::boolean, false) or lvl < 1 then continue; end if;
    pts := pts + (d ->> 'weight')::numeric * (_scale -> 'points' ->> (least(5, lvl) - 1))::numeric; w := w + (d ->> 'weight')::numeric;
  end loop;
  sev := case when w > 0 then round(pts / w, 9) else 0 end;
  pp := (_scale -> 'probability' -> (p - 1) ->> 'value')::numeric;
  for c in select x from jsonb_array_elements(coalesce(_controls, '[]'::jsonb)) x loop
    if not coalesce((c ->> 'active')::boolean, true) then continue; end if;
    des := 0; exe := 0;
    for k in select x from jsonb_array_elements(_scale -> 'control' -> 'design') x loop
      des := des + (k ->> 'weight')::numeric / 100 * least((k ->> 'max')::numeric, greatest(0, coalesce((c ->> (k ->> 'key'))::numeric, 0))) / (k ->> 'max')::numeric;
    end loop;
    for k in select x from jsonb_array_elements(_scale -> 'control' -> 'execution') x loop
      if coalesce((c ->> (k ->> 'key'))::boolean, false) then exe := exe + (k ->> 'weight')::numeric / 100; end if;
    end loop;
    f := coalesce((c ->> 'cdc_f_saved')::numeric, (0.5 * des + 0.5 * exe) * coalesce((_scale -> 'control' -> 'factors' ->> least(3, greatest(0, coalesce((c ->> 'mit_probability')::integer, 0))))::numeric, 0));
    i := coalesce((c ->> 'cdc_i_saved')::numeric, (0.5 * des + 0.5 * exe) * coalesce((_scale -> 'control' -> 'factors' ->> least(3, greatest(0, coalesce((c ->> 'mit_impact')::integer, 0))))::numeric, 0));
    if f > 0 then sf := sf + f; nf := nf + 1; end if;
    if i > 0 then si := si + i; ni := ni + 1; end if;
  end loop;
  rp := round(pp * (1 - case when nf > 0 then sf / nf else 0 end), 9);
  rs := round(sev * (1 - case when ni > 0 then si / ni else 0 end), 9);
  select coalesce(min(o), 5) into sl from jsonb_array_elements_text(_scale -> 'severityBands') with ordinality b(v, o) where sev < b.v::numeric;
  select coalesce(min(o), 5) into rpl from jsonb_array_elements_text(_scale -> 'probabilityBands') with ordinality b(v, o) where rp < b.v::numeric;
  select coalesce(min(o), 5) into rsl from jsonb_array_elements_text(_scale -> 'severityBands') with ordinality b(v, o) where rs < b.v::numeric;
  return jsonb_build_object('probability', p, 'severity', least(5, sl), 'inherent', _scale -> 'grid' ->> (p || '-' || least(5, sl)),
    'residual_probability', least(5, rpl), 'residual_severity', least(5, rsl), 'residual', _scale -> 'grid' ->> (least(5, rpl) || '-' || least(5, rsl)));
end $$;

-- The official risk, its controls, names and valuation, as one photograph.
create or replace function public.ro_base(_risk uuid) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r public.risks; v_controls jsonb; v_scale jsonb;
begin
  select * into r from public.risks where id = _risk;
  if not found then return null; end if;
  select coalesce(jsonb_agg((to_jsonb(c) - 'created_at' - 'updated_at' - 'updated_by' - 'created_by' - 'risk_id' - 'annual_cost' - 'design' - 'effectiveness')
      || jsonb_build_object('cdc_f_saved', k.cdc_f_saved, 'cdc_i_saved', k.cdc_i_saved) order by c.id), '[]'::jsonb) into v_controls
    from public.risk_controls k join public.controls c on c.id = k.control_id where k.risk_id = _risk;
  v_scale := public.risk_scale(r.organization_id, r.management_unit_id, r.method_id);
  return jsonb_build_object(
    'risk', to_jsonb(r) - 'updated_at' - 'assigned_to' - 'assigned_at' - 'assigned_name' - 'needs_review' - 'change_reason' - 'import_source' - 'process_id',
    'process_ids', coalesce((select jsonb_agg(p.process_id order by p.process_id) from public.risk_processes p where p.risk_id = _risk), '[]'::jsonb),
    'controls', v_controls, 'scale_hash', md5(coalesce(v_scale::text, '')), 'score', public.ro_score(v_scale, r.probability, r.impacts, v_controls),
    'area', (select a.name from public.areas a where a.id = r.area_id), 'unit', (select u.name from public.management_units u where u.id = r.management_unit_id));
end $$;
create or replace function public.ro_hash(_base jsonb) returns text language sql immutable set search_path = public as $$ select md5((_base - 'area' - 'unit' - 'score')::text) $$;

create or replace function public.ro_actor() returns text language sql stable security definer set search_path = public as $$
  select coalesce(nullif(btrim(p.full_name), ''), p.email) from public.profiles p where p.id = auth.uid()
$$;
create or replace function public.ro_log(_report uuid, _item uuid, _action text, _note text default null) returns void language sql security definer set search_path = public as $$
  insert into public.ro_report_log (organization_id, report_id, item_id, period, action, note, actor, actor_name)
  select r.organization_id, r.id, _item, r.period, _action, left(_note, 2000), auth.uid(), public.ro_actor() from public.ro_reports r where r.id = _report
$$;

-- Validated, active risks a person reports: those of their department, or of the units they were given.
create or replace function public.ro_scope(_org uuid, _user uuid) returns setof uuid language sql stable security definer set search_path = public as $$
  select r.id from public.risks r where r.organization_id = _org and r.status = 'validado' and r.archived_at is null and (
    r.area_id = (select m.area_id from public.organization_members m where m.organization_id = _org and m.user_id = _user)
    or r.management_unit_id in (select u.management_unit_id from public.ro_reporting_units u where u.organization_id = _org and u.user_id = _user))
$$;

-- ===== who reads what =====
-- The report's author always; Risk staff once it was sent (a draft shows them only its header).
create or replace function public.ro_can_read(_report uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.ro_reports r where r.id = _report and r.organization_id = public.current_org_id()
    and (r.user_id = auth.uid() or (public.is_org_staff() and r.status <> 'draft')))
$$;
do $$
declare t text;
begin
  foreach t in array array['ro_periods', 'ro_reporting_units', 'ro_reports', 'ro_items', 'ro_report_plans', 'ro_report_log', 'ro_sequences', 'ro_finalized_risks', 'ro_records', 'ro_plan_links'] loop
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('alter table public.%I enable row level security', t);
    if t not in ('ro_sequences', 'ro_finalized_risks') then execute format('grant select on public.%I to authenticated', t); end if;
  end loop;
end $$;
create policy "read ro periods" on public.ro_periods for select to authenticated using (organization_id = (select public.current_org_id()));
grant insert, delete on public.ro_reporting_units to authenticated;
create policy "read ro reporting units" on public.ro_reporting_units for select to authenticated using (organization_id = (select public.current_org_id()) and (user_id = (select auth.uid()) or (select public.is_org_staff())));
create policy "admin insert ro reporting units" on public.ro_reporting_units for insert to authenticated with check (organization_id = (select public.current_org_id()) and (select public.is_org_admin())
  and exists (select 1 from public.organization_members m where m.organization_id = ro_reporting_units.organization_id and m.user_id = ro_reporting_units.user_id)
  and exists (select 1 from public.management_units u where u.id = management_unit_id and u.organization_id = ro_reporting_units.organization_id));
create policy "admin delete ro reporting units" on public.ro_reporting_units for delete to authenticated using (organization_id = (select public.current_org_id()) and (select public.is_org_admin()));
create policy "read ro reports" on public.ro_reports for select to authenticated using (organization_id = (select public.current_org_id()) and (user_id = (select auth.uid()) or (select public.is_org_staff())));
create policy "read ro items" on public.ro_items for select to authenticated using (public.ro_can_read(report_id));
create policy "read ro report plans" on public.ro_report_plans for select to authenticated using (public.ro_can_read(report_id));
create policy "read ro report log" on public.ro_report_log for select to authenticated using (organization_id = (select public.current_org_id())
  and case when report_id is null then (select public.is_org_staff()) else public.ro_can_read(report_id) end);
create policy "read ro records" on public.ro_records for select to authenticated using (organization_id = (select public.current_org_id()) and ((select public.is_org_staff()) or reported_by = (select auth.uid())));
create policy "read ro plan links" on public.ro_plan_links for select to authenticated using (plan_id in (select p.id from public.action_plans p));

-- ===== reception =====
create or replace function public.ro_last_period() returns date language sql stable set search_path = public as $$
  select (date_trunc('month', now() at time zone 'America/Guatemala') - interval '1 month')::date
$$;
create or replace function public.ro_set_period(p_period date, p_open boolean) returns void language plpgsql security definer set search_path = public as $$
declare org uuid := public.current_org_id();
begin
  if org is null or not public.is_org_staff() then raise exception 'not allowed'; end if;
  if p_period is null or p_open is null or extract(day from p_period) <> 1 or p_period > public.ro_last_period() then raise exception 'ro: period'; end if;
  insert into public.ro_periods (organization_id, period, open, changed_by, changed_by_name) values (org, p_period, p_open, auth.uid(), public.ro_actor())
    on conflict (organization_id, period) do update set open = excluded.open, changed_by = excluded.changed_by, changed_by_name = excluded.changed_by_name, changed_at = now();
  insert into public.ro_report_log (organization_id, period, action, actor, actor_name) values (org, p_period, case when p_open then 'apertura' else 'cierre_recepcion' end, auth.uid(), public.ro_actor());
end $$;

-- ===== draft =====
-- Adds the risks and open plans in scope that the report lacks, and drops undeclared risks that left it.
create or replace function public.ro_sync(_report uuid) returns void language plpgsql security definer set search_path = public as $$
declare rep public.ro_reports;
begin
  select * into rep from public.ro_reports where id = _report;
  insert into public.ro_items (report_id, risk_id, base, base_hash)
    select rep.id, b.id, b.base, public.ro_hash(b.base) from (select s as id, public.ro_base(s) as base from public.ro_scope(rep.organization_id, rep.user_id) s
      where not exists (select 1 from public.ro_items i where i.report_id = rep.id and i.risk_id = s)) b;
  delete from public.ro_items i where i.report_id = rep.id and i.declaration is null and i.risk_id not in (select public.ro_scope(rep.organization_id, rep.user_id));
  -- Not started yet: compare with today's risk.
  update public.ro_items i set base = b.base, base_hash = public.ro_hash(b.base) from (select x.id, public.ro_base(x.risk_id) as base from public.ro_items x where x.report_id = rep.id and x.declaration is null) b
    where i.id = b.id and i.base_hash <> public.ro_hash(b.base);
  -- A plan that serves several of the risks is followed up once.
  insert into public.ro_report_plans (report_id, plan_id, base, status)
    select rep.id, p.id, jsonb_build_object('description', p.description, 'due_date', p.due_date, 'status', p.status, 'responsible', p.responsible_name), p.status
      from public.action_plans p where p.organization_id = rep.organization_id and p.status in ('pendiente', 'en_curso')
        and exists (select 1 from public.ro_items i where i.report_id = rep.id and (i.risk_id = p.risk_id or exists (select 1 from public.ro_plan_links l where l.plan_id = p.id and l.risk_id = i.risk_id)))
    on conflict (report_id, plan_id) do nothing;
  delete from public.ro_report_plans rp using public.action_plans p where rp.report_id = rep.id and p.id = rp.plan_id and p.status not in ('pendiente', 'en_curso') and rp.note is null;
end $$;

create or replace function public.ro_start(p_period date) returns uuid language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); org uuid := public.current_org_id(); m public.organization_members; v_id uuid; v_status text; v_unit uuid; v_whole boolean;
begin
  if uid is null or org is null then raise exception 'not allowed'; end if;
  if p_period is null or extract(day from p_period) <> 1 or p_period > public.ro_last_period() then raise exception 'ro: period'; end if;
  select id, status into v_id, v_status from public.ro_reports where organization_id = org and period = p_period and user_id = uid;
  if found then
    if v_status = 'draft' then perform public.ro_sync(v_id); end if;
    return v_id;
  end if;
  select * into m from public.organization_members where organization_id = org and user_id = uid;
  select u.management_unit_id into v_unit from public.ro_reporting_units u where u.organization_id = org and u.user_id = uid order by u.created_at limit 1;
  v_whole := found;
  if m.area_id is null and not v_whole then raise exception 'ro: no scope'; end if;
  if not exists (select 1 from public.ro_scope(org, uid)) then raise exception 'ro: no risks'; end if;
  insert into public.ro_reports (organization_id, period, user_id, user_name, area_id, area_name, management_unit_id, unit_name, whole_unit)
    select org, p_period, uid, public.ro_actor(), a.id, a.name, coalesce(v_unit, a.management_unit_id), (select u.name from public.management_units u where u.id = coalesce(v_unit, a.management_unit_id)), v_whole
      from (select 1) one left join public.areas a on a.id = m.area_id
    returning id into v_id;
  perform public.ro_sync(v_id);
  perform public.ro_log(v_id, null, 'inicio');
  return v_id;
end $$;

-- What a proposal may hold. Organization, department, unit, status and anything else sent by the browser is dropped.
create or replace function public.ro_clean_proposal(_p jsonb) returns jsonb language sql immutable set search_path = public as $$
  select case when jsonb_typeof(_p -> 'fields') = 'object' then jsonb_build_object(
    'fields', coalesce((select jsonb_object_agg(e.key, e.value) from jsonb_each(_p -> 'fields') e where e.key in ('process_ids', 'category_id', 'activity', 'risk', 'cause', 'consequence', 'probability', 'impacts',
      'risk_type_id', 'event_type_id', 'factor_id', 'business_line_id', 'treatment', 'external_code', 'method_id')), '{}'::jsonb),
    'controls', case when jsonb_typeof(_p -> 'controls') = 'array' then _p -> 'controls' else '[]'::jsonb end) end
$$;

create or replace function public.ro_save_item(p_item uuid, p_rev integer, p_data jsonb) returns integer language plpgsql security definer set search_path = public as $$
declare i public.ro_items; rep public.ro_reports; uid uuid := auth.uid(); mine boolean; decl text := p_data ->> 'declaration'; disp text := p_data ->> 'disposition'; ev jsonb; prop jsonb; just text; keep boolean;
begin
  select * into i from public.ro_items where id = p_item for update;
  if not found then raise exception 'not allowed'; end if;
  select * into rep from public.ro_reports where id = i.report_id for update;
  if rep.organization_id is distinct from public.current_org_id() then raise exception 'not allowed'; end if;
  mine := rep.user_id = uid;
  if mine and not (rep.status = 'draft' or (rep.status = 'returned' and i.review = 'correction')) then raise exception 'ro: locked'; end if;
  if not mine and not (public.is_org_staff() and rep.status in ('submitted', 'review') and i.review <> 'accepted') then raise exception 'ro: locked'; end if;
  if not mine then perform public.ro_take(rep.id); end if;
  if i.rev is distinct from p_rev then raise exception 'ro: conflict'; end if;
  if jsonb_typeof(p_data) <> 'object' or pg_column_size(p_data) > 400000 then raise exception 'invalid input'; end if;
  if decl is not null and decl not in ('PT', 'OC') then raise exception 'invalid input'; end if;
  if decl is distinct from 'OC' then
    ev := '[]'::jsonb; disp := null; prop := null; just := null; keep := false;
  else
    ev := coalesce(p_data -> 'events', '[]'::jsonb);
    if jsonb_typeof(ev) <> 'array' or jsonb_array_length(ev) > 50 then raise exception 'invalid input'; end if;
    prop := case when disp in ('update', 'new') then public.ro_clean_proposal(p_data -> 'proposal') end;
    just := nullif(left(btrim(coalesce(p_data ->> 'justification', '')), 900), '');
    keep := disp = 'keep' and coalesce((p_data ->> 'no_changes_confirmed')::boolean, false);
  end if;
  -- The analyst may complete or correct data, never speak for the owner.
  if not mine and (decl is distinct from i.declaration or (disp = 'keep' and i.disposition is distinct from 'keep')) then raise exception 'ro: owner only'; end if;
  if not mine then keep := i.no_changes_confirmed and disp = 'keep'; end if;
  update public.ro_items set declaration = decl, events = ev, disposition = disp, proposal = prop, justification = just, no_changes_confirmed = keep,
    note = nullif(left(btrim(coalesce(p_data ->> 'note', '')), 1000), ''), change_checked = false, rev = rev + 1, updated_at = now() where id = i.id;
  update public.ro_reports set updated_at = now() where id = rep.id;
  if not mine then
    perform public.ro_log(rep.id, i.id, 'ajuste_riesgos', left(concat_ws('; ', case when ev <> i.events then 'Eventos: ' || i.events::text || ' → ' || ev::text end,
      case when prop is distinct from i.proposal or disp is distinct from i.disposition then 'Propuesta del riesgo modificada' end, case when just is distinct from i.justification then 'Justificación modificada' end), 2000));
  end if;
  return i.rev + 1;
end $$;

create or replace function public.ro_save_plan(p_id uuid, p_rev integer, p_status text, p_note text) returns integer language plpgsql security definer set search_path = public as $$
declare x public.ro_report_plans; rep public.ro_reports;
begin
  select * into x from public.ro_report_plans where id = p_id for update;
  if not found then raise exception 'not allowed'; end if;
  select * into rep from public.ro_reports where id = x.report_id;
  if rep.organization_id is distinct from public.current_org_id() or not ((rep.user_id = auth.uid() and rep.status in ('draft', 'returned')) or (rep.user_id <> auth.uid() and public.is_org_staff() and rep.status in ('submitted', 'review'))) then raise exception 'ro: locked'; end if;
  if x.rev is distinct from p_rev then raise exception 'ro: conflict'; end if;
  if p_status not in ('pendiente', 'en_curso', 'completado') then raise exception 'invalid input'; end if;
  update public.ro_report_plans set status = p_status, note = nullif(left(btrim(coalesce(p_note, '')), 1500), ''), rev = rev + 1, updated_at = now() where id = x.id;
  if rep.user_id <> auth.uid() then perform public.ro_take(rep.id); perform public.ro_log(rep.id, null, 'ajuste_plan', x.base ->> 'description'); end if;
  return x.rev + 1;
end $$;

create or replace function public.ro_mark_pt(p_report uuid) returns integer language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if not exists (select 1 from public.ro_reports r where r.id = p_report and r.organization_id = public.current_org_id() and r.user_id = auth.uid() and r.status = 'draft') then raise exception 'ro: locked'; end if;
  update public.ro_items set declaration = 'PT', rev = rev + 1, updated_at = now() where report_id = p_report and declaration is null;
  get diagnostics n = row_count;
  return n;
end $$;

-- ===== what is missing =====
create or replace function public.ro_event_problems(_org uuid, _e jsonb) returns setof text language plpgsql stable security definer set search_path = public as $$
declare oc date; di date; bk date; g numeric; c numeric; o numeric; today date := (now() at time zone 'America/Guatemala')::date;
begin
  if coalesce(btrim(_e ->> 'description'), '') = '' or char_length(_e ->> 'description') > 100 then return next 'description'; end if;
  begin
    oc := nullif(_e ->> 'occurred_on', '')::date; di := nullif(_e ->> 'discovered_on', '')::date; bk := nullif(_e ->> 'booked_on', '')::date;
    g := coalesce(nullif(_e ->> 'gross', '')::numeric, 0); c := coalesce(nullif(_e ->> 'recovered_cover', '')::numeric, 0); o := coalesce(nullif(_e ->> 'recovered_other', '')::numeric, 0);
  exception when others then
    return next 'format'; return;
  end;
  if oc is null or oc > today then return next 'occurred_on'; end if;
  if di is null or di > today or di < oc then return next 'discovered_on'; end if;
  if (bk is null and g > 0) or bk > today or bk < oc or bk < di then return next 'booked_on'; end if;
  if g < 0 or g > 9999999999999999 or g = 'NaN'::numeric then return next 'gross'; end if;
  if c < 0 or o < 0 or c + o > g then return next 'recovered'; end if;
  if not exists (select 1 from public.ro_catalog k where k.organization_id = _org and k.active and k.kind = 'process' and k.code = _e ->> 'process_code') then return next 'process_code'; end if;
  if _e ->> 'process_code' = '15' and coalesce(btrim(_e ->> 'process_other'), '') = '' then return next 'process_other'; end if;
  if not exists (select 1 from public.ro_catalog k where k.organization_id = _org and k.active and k.kind = 'municipality' and k.code = _e ->> 'municipality') then return next 'municipality'; end if;
  if not exists (select 1 from public.ro_catalog k where k.organization_id = _org and k.active and k.kind = 'currency' and k.code = _e ->> 'currency') then return next 'currency'; end if;
  if not exists (select 1 from public.ro_catalog k where k.organization_id = _org and k.active and k.kind = 'associated_risk' and k.code = _e ->> 'associated_risk') then return next 'associated_risk'; end if;
  if _e ->> 'associated_risk' = '8' and coalesce(btrim(_e ->> 'associated_other'), '') = '' then return next 'associated_other'; end if;
  if not exists (select 1 from public.ro_catalog k where k.organization_id = _org and k.active and k.kind = 'business_line' and k.code = _e ->> 'line_code') then return next 'line_code'; end if;
  if coalesce((_e ->> 'has_account')::boolean, false) and (g = 0 or coalesce(btrim(_e ->> 'account'), '') = '') then return next 'account'; end if;
end $$;

-- p_stage: 'submit' = what the owner must complete; 'approve' adds what Risk needs to close.
create or replace function public.ro_problems(p_report uuid, p_stage text default 'submit') returns table (item_id uuid, plan_row_id uuid, problem text) language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare rep public.ro_reports; i public.ro_items; e jsonb; n integer; x text; f jsonb; a uuid;
begin
  if not public.ro_can_read(p_report) then raise exception 'not allowed'; end if;
  select * into rep from public.ro_reports where id = p_report;
  for i in select * from public.ro_items t where t.report_id = p_report loop
    item_id := i.id; plan_row_id := null;
    if i.declaration is null then problem := 'undeclared'; return next; continue; end if;
    if i.declaration = 'OC' then
      if i.events = '[]'::jsonb then problem := 'no_events'; return next; end if;
      for e, n in select t.v, t.o from jsonb_array_elements(i.events) with ordinality t(v, o) loop
        for x in select public.ro_event_problems(rep.organization_id, e) loop problem := 'event:' || n || ':' || x; return next; end loop;
        a := nullif(e ->> 'alert_id', '')::uuid;
        if a is not null and (not exists (select 1 from public.events v where v.id = a and v.organization_id = rep.organization_id and (v.risk_id is null or v.risk_id = i.risk_id))
           or exists (select 1 from public.ro_records k where k.event_id = a)
           or (select count(*) from public.ro_items t, jsonb_array_elements(t.events) v where t.report_id = p_report and v ->> 'alert_id' = a::text) > 1) then
          problem := 'event:' || n || ':alert_id'; return next;
        end if;
      end loop;
      if i.disposition is null then problem := 'disposition'; return next;
      elsif i.disposition = 'keep' then
        if not i.no_changes_confirmed then problem := 'confirm'; return next; end if;
      else
        if i.justification is null then problem := 'justification'; return next; end if;
        if i.proposal is null or coalesce(btrim(i.proposal -> 'fields' ->> 'risk'), '') = '' then problem := 'proposal'; return next; end if;
        if not exists (select 1 from public.evidence_links l join public.evidence_files v on v.id = l.evidence_id where l.ro_item_id = i.id and v.status = 'ready') then problem := 'evidence'; return next; end if;
      end if;
    end if;
    if p_stage = 'approve' then
      if i.review <> 'accepted' then problem := 'not_accepted'; return next; end if;
      if public.ro_hash(public.ro_base(i.risk_id)) <> i.base_hash or exists (select 1 from public.risks r where r.id = i.risk_id and (r.archived_at is not null)) then problem := 'base'; return next; end if;
      if exists (select 1 from public.ro_finalized_risks z where z.organization_id = rep.organization_id and z.period = rep.period and z.risk_id = i.risk_id) then problem := 'overlap'; return next; end if;
      if i.base -> 'score' is null or i.base ->> 'score' is null then problem := 'method'; return next; end if;
      if i.declaration = 'OC' then
        f := (i.base -> 'risk') || coalesce(i.proposal -> 'fields', '{}'::jsonb);
        if not exists (select 1 from public.event_types t where t.id = nullif(f ->> 'event_type_id', '')::uuid and t.level = 3) then problem := 'event_type'; return next; end if;
        if not exists (select 1 from public.risk_factors t where t.id = nullif(f ->> 'factor_id', '')::uuid and t.ro_code is not null) then problem := 'factor'; return next; end if;
      end if;
    end if;
  end loop;
  item_id := null;
  for plan_row_id, problem in
    select rp.id, 'plan_note' from public.ro_report_plans rp join public.action_plans p on p.id = rp.plan_id where rp.report_id = p_report and rp.note is null and p.status in ('pendiente', 'en_curso')
    union all select rp.id, 'plan_stages' from public.ro_report_plans rp where rp.report_id = p_report and rp.status = 'completado'
      and exists (select 1 from public.action_plan_steps s where s.plan_id = rp.plan_id and s.verified_at is null) loop
    return next;
  end loop;
end $$;

create or replace function public.ro_notify(_report uuid, _to_staff boolean, _text text) returns void language sql security definer set search_path = public as $$
  insert into public.notifications (user_id, kind, message, ro_report_id)
  select u.id, 'ro_report', left('Reporte mensual ' || to_char(r.period, 'MM/YYYY') || ' de ' || coalesce(r.user_name, '—') || coalesce(' · ' || coalesce(case when r.whole_unit then r.unit_name end, r.area_name), '') || ': ' || _text, 500), r.id
  from public.ro_reports r cross join lateral (
    select m.user_id as id from public.organization_members m where _to_staff and m.organization_id = r.organization_id and m.role::text in ('admin', 'analyst') and (r.reviewer_id is null or m.user_id = r.reviewer_id)
    union select r.user_id where not _to_staff) u
  where r.id = _report and u.id is distinct from auth.uid()
$$;

create or replace function public.ro_submit(p_report uuid, p_accept_late boolean default false) returns void language plpgsql security definer set search_path = public as $$
declare rep public.ro_reports; n integer; v_open boolean;
begin
  select * into rep from public.ro_reports where id = p_report for update;
  if not found or rep.organization_id is distinct from public.current_org_id() or rep.user_id <> auth.uid() then raise exception 'not allowed'; end if;
  if rep.status not in ('draft', 'returned') then raise exception 'ro: locked'; end if;
  if rep.status = 'draft' then perform public.ro_sync(rep.id); end if;
  select count(*) into n from public.ro_problems(rep.id, 'submit');
  if n > 0 then raise exception 'ro: incomplete'; end if;
  if not exists (select 1 from public.ro_items where report_id = rep.id) then raise exception 'ro: no risks'; end if;
  select open into v_open from public.ro_periods where organization_id = rep.organization_id and period = rep.period;
  if not coalesce(v_open, false) and not rep.late then
    if not coalesce(p_accept_late, false) then raise exception 'ro: late'; end if;
    update public.ro_reports set late = true, late_at = now() where id = rep.id;
  end if;
  update public.ro_items set review = 'pending', change_checked = false where report_id = rep.id and review = 'correction';
  update public.evidence_links l set pending = false from public.evidence_files f where f.id = l.evidence_id and l.pending and f.status in ('ready', 'quarantine')
    and (l.ro_item_id in (select id from public.ro_items where report_id = rep.id) or l.ro_plan_id in (select id from public.ro_report_plans where report_id = rep.id));
  update public.ro_reports set status = case when rep.reviewer_id is null then 'submitted' else 'review' end, submitted_at = now(), first_submitted_at = coalesce(first_submitted_at, now()), updated_at = now() where id = rep.id;
  perform public.ro_log(rep.id, null, case when rep.status = 'draft' then 'envio' else 'reenvio' end, case when not coalesce(v_open, false) then 'Fuera del período de recepción' end);
  perform public.ro_notify(rep.id, true, case when rep.status = 'draft' then 'enviado para revisión' else 'corregido y enviado de nuevo' end);
end $$;

-- Cancels the author's own draft and returns the stored files to remove. Nothing that was ever sent can be cancelled.
create or replace function public.ro_cancel(p_report uuid) returns text[] language plpgsql security definer set search_path = public as $$
declare rep public.ro_reports; v_paths text[];
begin
  select * into rep from public.ro_reports where id = p_report for update;
  if not found or rep.organization_id is distinct from public.current_org_id() or rep.user_id <> auth.uid() or rep.status <> 'draft' or rep.first_submitted_at is not null then raise exception 'ro: locked'; end if;
  with l as (select distinct l.evidence_id from public.evidence_links l where l.ro_item_id in (select id from public.ro_items where report_id = rep.id) or l.ro_plan_id in (select id from public.ro_report_plans where report_id = rep.id)),
    f as (update public.evidence_files f set status = 'discarded' from l where f.id = l.evidence_id returning f.id, f.object_path)
  select array_agg(object_path) into v_paths from f where public.log_evidence(f.id, 'retiro', 'Borrador de reporte cancelado') is not null or true;
  perform public.ro_log(rep.id, null, 'cancelacion');
  delete from public.ro_reports where id = rep.id;
  return coalesce(v_paths, '{}');
end $$;

-- ===== review =====
-- The first analyst who works on a report keeps it; an administrator may always step in. Nobody reviews their own.
create or replace function public.ro_take(p_report uuid) returns void language plpgsql security definer set search_path = public as $$
declare rep public.ro_reports;
begin
  select * into rep from public.ro_reports where id = p_report for update;
  if not found or rep.organization_id is distinct from public.current_org_id() or not public.is_org_staff() then raise exception 'not allowed'; end if;
  if rep.user_id = auth.uid() then raise exception 'ro: own report'; end if;
  if rep.status not in ('submitted', 'review') then raise exception 'ro: locked'; end if;
  if rep.reviewer_id is not null and rep.reviewer_id <> auth.uid() and not public.is_org_admin() then raise exception 'taken by %', coalesce(rep.reviewer_name, '—'); end if;
  if rep.status = 'submitted' or rep.reviewer_id is distinct from auth.uid() then
    update public.ro_reports set status = 'review', reviewer_id = auth.uid(), reviewer_name = public.ro_actor(), updated_at = now() where id = rep.id;
    perform public.ro_log(rep.id, null, 'en_revision');
  end if;
end $$;

create or replace function public.ro_review_item(p_item uuid, p_rev integer, p_review text, p_note text default null, p_change_checked boolean default false) returns void language plpgsql security definer set search_path = public as $$
declare i public.ro_items; v_note text := nullif(left(btrim(coalesce(p_note, '')), 1000), '');
begin
  select * into i from public.ro_items where id = p_item for update;
  if not found then raise exception 'not allowed'; end if;
  perform public.ro_take(i.report_id);
  if i.rev is distinct from p_rev then raise exception 'ro: conflict'; end if;
  if p_review not in ('accepted', 'correction', 'pending') then raise exception 'invalid input'; end if;
  if p_review = 'correction' and v_note is null then raise exception 'note required'; end if;
  if p_review = 'accepted' and i.declaration = 'OC' and not coalesce(p_change_checked, false) then raise exception 'ro: check changes'; end if;
  update public.ro_items set review = p_review, review_note = v_note, reviewed_by_name = public.ro_actor(), reviewed_at = now(), change_checked = p_review = 'accepted' and coalesce(p_change_checked, false) where id = i.id;
  perform public.ro_log(i.report_id, i.id, case p_review when 'accepted' then 'aceptado' when 'correction' then 'requiere_correccion' else 'pendiente' end, v_note);
end $$;

create or replace function public.ro_accept_pt(p_report uuid) returns integer language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  perform public.ro_take(p_report);
  update public.ro_items set review = 'accepted', review_note = null, reviewed_by_name = public.ro_actor(), reviewed_at = now() where report_id = p_report and declaration = 'PT' and review = 'pending';
  get diagnostics n = row_count;
  perform public.ro_log(p_report, null, 'aceptado', n || ' declaraciones PT');
  return n;
end $$;

create or replace function public.ro_return(p_report uuid, p_note text) returns void language plpgsql security definer set search_path = public as $$
declare v_note text := nullif(left(btrim(coalesce(p_note, '')), 1000), '');
begin
  perform public.ro_take(p_report);
  if v_note is null then raise exception 'note required'; end if;
  if not exists (select 1 from public.ro_items where report_id = p_report and review = 'correction') then raise exception 'ro: nothing to correct'; end if;
  update public.ro_reports set status = 'returned', review_note = v_note, updated_at = now() where id = p_report;
  perform public.ro_log(p_report, null, 'devolucion', v_note);
  perform public.ro_notify(p_report, false, 'devuelto para corrección — ' || v_note);
end $$;

-- The official risk changed since the report was started: compare with today's, keep the proposal, review again.
create or replace function public.ro_rebase_item(p_item uuid) returns void language plpgsql security definer set search_path = public as $$
declare i public.ro_items; b jsonb;
begin
  select * into i from public.ro_items where id = p_item for update;
  if not found then raise exception 'not allowed'; end if;
  perform public.ro_take(i.report_id);
  b := public.ro_base(i.risk_id);
  update public.ro_items set base = b, base_hash = public.ro_hash(b), review = 'pending', change_checked = false, rev = rev + 1, updated_at = now() where id = i.id;
  perform public.ro_log(i.report_id, i.id, 'base_actualizada');
end $$;

-- ===== closing =====
create or replace function public.ro_next_code(_org uuid, _class text, _period date) returns text language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  insert into public.ro_sequences as s (organization_id, year, class, last) values (_org, extract(year from _period)::integer, _class, 1)
    on conflict (organization_id, year, class) do update set last = s.last + 1 where s.last < 9999 returning last into n;
  if n is null then raise exception 'ro: sequence full'; end if;
  return _class || lpad(n::text, 4, '0') || to_char(_period, 'MMYYYY');
end $$;

create or replace function public.ro_approve(p_report uuid) returns integer language plpgsql security definer set search_path = public as $$
declare rep public.ro_reports; i public.ro_items; e jsonb; b jsonb; r jsonb; rp record; v_risk uuid; v_change uuid; v_code text; v_n integer := 0; v_text text; v_label text; v_data jsonb; v_procs text; v_proc_codes text; v_update uuid;
  g numeric; c numeric; o numeric; months text[] := array['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
begin
  -- One closing at a time per organization: reports can share plans, controls and sequences.
  perform pg_advisory_xact_lock(hashtextextended('ro_approve:' || coalesce(public.current_org_id()::text, ''), 0));
  perform public.ro_take(p_report);
  select * into rep from public.ro_reports where id = p_report for update;
  perform 1 from public.risks x where x.id in (select risk_id from public.ro_items where report_id = p_report) order by x.id for update;
  if exists (select 1 from public.ro_problems(p_report, 'approve')) then raise exception 'ro: incomplete'; end if;
  v_label := 'Reporte mensual ' || to_char(rep.period, 'MM/YYYY');

  for i in select * from public.ro_items where report_id = p_report order by (base -> 'risk' ->> 'code')::integer nulls last, id loop
    insert into public.ro_finalized_risks (organization_id, period, risk_id, report_id) values (rep.organization_id, rep.period, i.risk_id, rep.id);
    v_risk := i.risk_id;
    if i.disposition in ('update', 'new') then
      v_text := left(v_label || ' (' || coalesce(rep.user_name, '—') || '): ' || i.justification, 1000);
      if i.disposition = 'new' then
        select s.id into v_risk from public.save_risk(null, (i.base -> 'risk') || (i.proposal -> 'fields') || jsonb_build_object('area_id', i.base -> 'risk' -> 'area_id', 'management_unit_id', i.base -> 'risk' -> 'management_unit_id',
          'external_code', case when i.proposal -> 'fields' ->> 'external_code' is distinct from i.base -> 'risk' ->> 'external_code' then i.proposal -> 'fields' -> 'external_code' end), i.proposal -> 'controls', 'borrador', null, false) s;
      end if;
      -- The same files, now also on the risk they support.
      insert into public.evidence_links (evidence_id, risk_id, purpose, pending) select l.evidence_id, v_risk, 'change', false from public.evidence_links l where l.ro_item_id = i.id;
      -- Through review, so the history keeps the proposal and then the valuation frozen by the validation.
      if i.disposition = 'update' then perform public.save_risk(v_risk, i.proposal -> 'fields', i.proposal -> 'controls', 'enviado', v_text, false); end if;
      update public.risks set status = 'validado', change_reason = case when i.disposition = 'new' then left(v_text || ' · Derivado de R' || (i.base -> 'risk' ->> 'code'), 1000) else v_text end where id = v_risk;
      select id into v_change from public.risk_changes where risk_id = v_risk and snapshot is not null order by created_at desc, id limit 1;
      -- Both rows share the transaction's time; the validation reads after the proposal.
      update public.risk_changes set created_at = clock_timestamp() where id = v_change;
      update public.evidence_links set risk_change_id = v_change where risk_id = v_risk and purpose = 'change' and risk_change_id is null and evidence_id in (select evidence_id from public.evidence_links where ro_item_id = i.id);
    end if;
    update public.ro_items set result_risk_id = v_risk where id = i.id;

    b := public.ro_base(v_risk); r := b -> 'risk';
    if b ->> 'score' is null then raise exception 'ro: method'; end if;
    select string_agg(p.code, ' | ' order by p.name), string_agg(p.name, ' | ' order by p.name) into v_proc_codes, v_procs from public.risk_processes k join public.processes p on p.id = k.process_id where k.risk_id = v_risk;
    v_data := jsonb_build_object(
      'mes', to_char(rep.period, 'MM') || '.' || months[extract(month from rep.period)::integer], 'anio', to_char(rep.period, 'YYYY'),
      'area_reporta', coalesce(b ->> 'unit', b ->> 'area'), 'gerencia', b ->> 'unit', 'departamento', b ->> 'area',
      'tipo_evento', (select t.code from public.event_types t where t.id = nullif(r ->> 'event_type_id', '')::uuid and t.level = 3), 'tipo_evento_nombre', (select t.name from public.event_types t where t.id = nullif(r ->> 'event_type_id', '')::uuid),
      'factor', (select t.ro_code from public.risk_factors t where t.id = nullif(r ->> 'factor_id', '')::uuid), 'factor_nombre', (select t.name from public.risk_factors t where t.id = nullif(r ->> 'factor_id', '')::uuid),
      'linea', (select t.code from public.ro_business_line_map t where t.business_line_id = nullif(r ->> 'business_line_id', '')::uuid),
      'probabilidad', b -> 'score' -> 'probability', 'severidad', b -> 'score' -> 'residual_severity', 'nivel_inherente', b -> 'score' -> 'inherent', 'nivel_residual', b -> 'score' -> 'residual',
      'procedimiento_codigo', v_proc_codes, 'procedimiento', v_procs,
      'riesgo_codigo', coalesce(r ->> 'external_code', 'R' || (r ->> 'code')), 'riesgo_interno', 'R' || (r ->> 'code'), 'riesgo', coalesce(nullif(btrim(r ->> 'risk'), ''), r ->> 'activity'),
      'tipo_matriz', (select t.name ->> 'es' from public.risk_types t where t.id = nullif(r ->> 'risk_type_id', '')::uuid));

    if i.declaration = 'PT' then
      insert into public.ro_records (organization_id, code, class, period, report_id, item_id, source_risk_id, risk_id, reported_by, area_id, management_unit_id, data, validated_by, validated_by_name)
        values (rep.organization_id, public.ro_next_code(rep.organization_id, 'PT', rep.period), 'PT', rep.period, rep.id, i.id, i.risk_id, v_risk, rep.user_id, nullif(r ->> 'area_id', '')::uuid, nullif(r ->> 'management_unit_id', '')::uuid, v_data, auth.uid(), public.ro_actor());
      v_n := v_n + 1;
    else
      for e in select x from jsonb_array_elements(i.events) x loop
        g := coalesce(nullif(e ->> 'gross', '')::numeric, 0); c := nullif(e ->> 'recovered_cover', '')::numeric; o := nullif(e ->> 'recovered_other', '')::numeric;
        insert into public.ro_records (organization_id, code, class, period, report_id, item_id, source_risk_id, risk_id, event_id, reported_by, area_id, management_unit_id, currency, gross, recovered_cover, recovered_other, net, data, validated_by, validated_by_name)
          values (rep.organization_id, public.ro_next_code(rep.organization_id, 'OC', rep.period), 'OC', rep.period, rep.id, i.id, i.risk_id, v_risk, nullif(e ->> 'alert_id', '')::uuid, rep.user_id, nullif(r ->> 'area_id', '')::uuid, nullif(r ->> 'management_unit_id', '')::uuid,
            e ->> 'currency', g, c, o, round(g - coalesce(c, 0) - coalesce(o, 0), 2),
            v_data || jsonb_build_object('linea', e ->> 'line_code', 'descripcion', btrim(e ->> 'description'), 'proceso', e ->> 'process_code', 'proceso_otro', case when e ->> 'process_code' = '15' then btrim(e ->> 'process_other') end,
              'fecha_ocurrencia', e ->> 'occurred_on', 'fecha_descubrimiento', e ->> 'discovered_on', 'fecha_contable', nullif(e ->> 'booked_on', ''),
              'municipio', e ->> 'municipality', 'municipio_nombre', (select k.label from public.ro_catalog k where k.organization_id = rep.organization_id and k.kind = 'municipality' and k.code = e ->> 'municipality'),
              'moneda', e ->> 'currency', 'cuenta', case when coalesce((e ->> 'has_account')::boolean, false) then btrim(e ->> 'account') end,
              'riesgo_asociado', e ->> 'associated_risk', 'riesgo_asociado_otro', case when e ->> 'associated_risk' = '8' then btrim(e ->> 'associated_other') end),
            auth.uid(), public.ro_actor());
        v_n := v_n + 1;
      end loop;
    end if;
  end loop;

  -- Plans: the official update happens only now, through the audited function.
  for rp in select x.*, p.status as now_status from public.ro_report_plans x join public.action_plans p on p.id = x.plan_id where x.report_id = p_report order by x.plan_id loop
    if rp.now_status not in ('pendiente', 'en_curso') then continue; end if;
    insert into public.evidence_links (evidence_id, plan_id, purpose, pending) select l.evidence_id, rp.plan_id, 'update', false from public.evidence_links l where l.ro_plan_id = rp.id;
    perform set_config('app.ro_plan_row', rp.id::text, true);
    perform public.update_action_plan(rp.plan_id, rp.status, left(v_label || ' (' || coalesce(rep.user_name, '—') || '): ' || rp.note, 2000));
    perform set_config('app.ro_plan_row', '', true);
  end loop;

  update public.ro_reports set status = 'approved', approved_at = now(), approved_by = auth.uid(), approved_by_name = public.ro_actor(), updated_at = now() where id = rep.id;
  perform public.ro_log(rep.id, null, 'validacion', v_n || ' registros en la BDD RO');
  perform public.ro_notify(rep.id, false, 'validado');
  return v_n;
end $$;

-- Which other risks a plan serves. Risk staff only; the plan, its history and its responsible stay one.
create or replace function public.set_plan_risks(p_plan uuid, p_risks uuid[]) returns void language plpgsql security definer set search_path = public as $$
declare p public.action_plans; ids uuid[] := coalesce(p_risks, '{}'); v_old text; v_new text;
begin
  select * into p from public.action_plans where id = p_plan for update;
  if not found or p.organization_id is distinct from public.current_org_id() or not public.is_org_staff() then raise exception 'not allowed'; end if;
  if p.status in ('completado', 'cancelado') then raise exception 'the plan is closed'; end if;
  if exists (select 1 from unnest(ids) x where not exists (select 1 from public.risks r where r.id = x and r.organization_id = p.organization_id and r.archived_at is null)) then raise exception 'not allowed'; end if;
  select string_agg('R' || r.code, ', ' order by r.code) into v_old from public.ro_plan_links l join public.risks r on r.id = l.risk_id where l.plan_id = p.id;
  delete from public.ro_plan_links where plan_id = p.id and risk_id <> all (ids);
  insert into public.ro_plan_links (plan_id, risk_id, created_by) select p.id, x, auth.uid() from (select distinct unnest(ids) x) q where x <> p.risk_id on conflict do nothing;
  select string_agg('R' || r.code, ', ' order by r.code) into v_new from public.ro_plan_links l join public.risks r on r.id = l.risk_id where l.plan_id = p.id;
  if v_old is distinct from v_new then
    perform set_config('app.plan_step_other', '1', true);
    insert into public.action_plan_updates (plan_id, changed_by, changed_by_name, status, due_date, note) values (p.id, auth.uid(), public.ro_actor(), p.status, p.due_date, 'Otros riesgos que atiende: ' || coalesce(v_old, '—') || ' → ' || coalesce(v_new, '—'));
  end if;
end $$;
-- People who see one of the plan's risks see the plan (not its files: those follow can_see_evidence).
create or replace function public.plan_serves_visible_risk(_plan uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.ro_plan_links l join public.risks r on r.id = l.risk_id where l.plan_id = _plan and r.area_id = public.user_area_id())
$$;
alter policy "read action plans" on public.action_plans using ((organization_id = (select public.current_org_id())) and ((select public.is_org_staff()) or (responsible_id = (select auth.uid())) or (risk_id in (select risks.id from public.risks)) or public.plan_serves_visible_risk(id)));

-- ===== evidence of a report =====
alter table public.evidence_links add column ro_item_id uuid references public.ro_items(id) on delete cascade, add column ro_plan_id uuid references public.ro_report_plans(id) on delete cascade;
do $$
declare c text;
begin
  select conname into c from pg_constraint where conrelid = 'public.evidence_links'::regclass and pg_get_constraintdef(oid) like '%num_nonnulls%';
  execute format('alter table public.evidence_links drop constraint %I', c);
end $$;
alter table public.evidence_links add constraint evidence_links_one_target check (num_nonnulls(risk_id, control_id, plan_id, event_id, ro_item_id, ro_plan_id) = 1);
create index evidence_links_ro_item_idx on public.evidence_links (ro_item_id) where ro_item_id is not null;
create index evidence_links_ro_plan_idx on public.evidence_links (ro_plan_id) where ro_plan_id is not null;
alter table public.evidence_links drop constraint evidence_links_purpose_check;
alter table public.evidence_links add constraint evidence_links_purpose_check check (purpose in ('general', 'change', 'execution', 'review', 'update', 'step', 'report'));

create or replace function public.can_see_evidence(_id uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.evidence_files f where f.id = _id and f.organization_id = public.current_org_id() and (
      (f.uploaded_by = auth.uid() and not exists (select 1 from public.evidence_links l where l.evidence_id = f.id))
      or exists (select 1 from public.evidence_links l where l.evidence_id = f.id and (
        (l.pending and f.uploaded_by = auth.uid()) or (not l.pending and (
          public.is_org_staff()
          or exists (select 1 from public.risks r where r.id = l.risk_id and r.area_id = public.user_area_id())
          or exists (select 1 from public.action_plans p left join public.risks r on r.id = p.risk_id
                where p.id = l.plan_id and (p.responsible_id = auth.uid() or r.area_id = public.user_area_id()))
          or ((l.control_id is not null or l.event_id is not null) and (f.uploaded_by = auth.uid() or f.area_id = public.user_area_id()))
          or exists (select 1 from public.ro_items i where i.id = l.ro_item_id and public.ro_can_read(i.report_id))
          or exists (select 1 from public.ro_report_plans i where i.id = l.ro_plan_id and public.ro_can_read(i.report_id))
        ))))
    ))
$$;
create or replace function public.can_attach_evidence(_kind text, _target uuid) returns boolean language sql stable security definer set search_path = public as $$
  select case _kind
    when 'risk' then exists (select 1 from public.risks r where r.id = _target and r.organization_id = public.current_org_id() and r.archived_at is null
      and (public.is_org_staff() or r.area_id = public.user_area_id()))
    when 'control' then exists (select 1 from public.controls c where c.id = _target and c.organization_id = public.current_org_id()
      and (public.is_org_staff() or c.created_by = auth.uid()
        or exists (select 1 from public.risk_controls k join public.risks r on r.id = k.risk_id where k.control_id = c.id and r.area_id = public.user_area_id() and r.archived_at is null)))
    when 'plan' then exists (select 1 from public.action_plans p left join public.risks r on r.id = p.risk_id
      where p.id = _target and p.organization_id = public.current_org_id()
      and (public.is_org_staff() or ((p.responsible_id = auth.uid() or r.area_id = public.user_area_id()) and p.status not in ('completado', 'cancelado'))))
    when 'event' then exists (select 1 from public.events e where e.id = _target and e.organization_id = public.current_org_id()
      and (public.is_org_staff() or (e.reported_by = auth.uid() and e.reviewed_at is null)))
    -- In a report: its author while they may edit that entry; Risk (never the author) while reviewing.
    when 'ro_item' then exists (select 1 from public.ro_items i join public.ro_reports r on r.id = i.report_id where i.id = _target and r.organization_id = public.current_org_id() and i.declaration = 'OC'
      and ((r.user_id = auth.uid() and (r.status = 'draft' or (r.status = 'returned' and i.review = 'correction'))) or (r.user_id <> auth.uid() and public.is_org_staff() and r.status in ('submitted', 'review') and i.review <> 'accepted')))
    when 'ro_plan' then exists (select 1 from public.ro_report_plans i join public.ro_reports r on r.id = i.report_id where i.id = _target and r.organization_id = public.current_org_id()
      and ((r.user_id = auth.uid() and r.status in ('draft', 'returned')) or (r.user_id <> auth.uid() and public.is_org_staff() and r.status in ('submitted', 'review'))))
    else false end
$$;
create or replace function public.evidence_begin(p_kind text, p_target uuid, p_purpose text, p_name text, p_size integer, p_note text default null, p_step uuid default null)
returns table (id uuid, object_path text) language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); org uuid := public.current_org_id(); cfg jsonb := public.evidence_config(); v_ext text; v_id uuid := gen_random_uuid(); v_name text; n integer; v_pending boolean;
begin
  if uid is null or org is null then raise exception 'not allowed'; end if;
  v_name := left(btrim(regexp_replace(coalesce(p_name, ''), '[[:cntrl:]/\\:*?"<>|]', '_', 'g')), 200);
  v_ext := lower(substring(v_name from '\.([A-Za-z0-9]+)$'));
  if v_ext is null or not (cfg -> 'extensions') ? v_ext then raise exception 'evidence: file type not allowed'; end if;
  if p_size is null or p_size <= 0 then raise exception 'evidence: empty file'; end if;
  if p_size > (cfg ->> 'max_mb')::integer * 1048576 then raise exception 'evidence: file too large'; end if;

  if p_kind = 'batch' then
    if p_target is null then raise exception 'not allowed'; end if;
    select count(*) into n from public.evidence_files f where f.batch = p_target and f.uploaded_by = uid and f.status in ('pending', 'quarantine', 'ready');
  else
    if not public.can_attach_evidence(p_kind, p_target) then raise exception 'not allowed'; end if;
    if not ((p_kind = 'risk' and p_purpose in ('general', 'change')) or (p_kind = 'control' and p_purpose in ('general', 'change', 'execution', 'review'))
         or (p_kind = 'plan' and p_purpose in ('general', 'update', 'step')) or (p_kind = 'event' and p_purpose = 'general') or (p_kind in ('ro_item', 'ro_plan') and p_purpose = 'report')) then
      raise exception 'invalid input';
    end if;
    if (p_purpose = 'step') <> (p_step is not null) or (p_step is not null and not exists (select 1 from public.action_plan_steps s where s.id = p_step and s.plan_id = p_target)) then
      raise exception 'invalid input';
    end if;
    -- What Risk adds while reviewing a report is part of it at once.
    v_pending := p_purpose <> 'general' and not (p_purpose = 'report' and public.is_org_staff() and not exists (
      select 1 from public.ro_reports r where r.user_id = uid and (r.id = (select i.report_id from public.ro_items i where i.id = p_target) or r.id = (select i.report_id from public.ro_report_plans i where i.id = p_target))));
    select count(*) into n from public.evidence_links l join public.evidence_files f on f.id = l.evidence_id
      where (l.pending or l.purpose = 'report') and l.purpose = p_purpose and p_purpose <> 'general' and (l.purpose = 'report' or f.uploaded_by = uid)
        and coalesce(l.risk_id, l.control_id, l.plan_id, l.ro_item_id, l.ro_plan_id) = p_target
        and l.plan_step_id is not distinct from p_step and f.status in ('pending', 'quarantine', 'ready');
  end if;
  if n >= (cfg ->> 'max_files')::integer then raise exception 'evidence: too many files'; end if;

  insert into public.evidence_files (id, organization_id, object_path, original_name, extension, size_bytes, note, batch, area_id, uploaded_by, uploaded_by_name)
    values (v_id, org, gen_random_uuid()::text || '/' || gen_random_uuid()::text || '.' || v_ext, v_name, v_ext, p_size, nullif(left(btrim(coalesce(p_note, '')), 500), ''),
      case when p_kind = 'batch' then p_target end, public.user_area_id(), uid, (select coalesce(nullif(btrim(p.full_name), ''), p.email) from public.profiles p where p.id = uid));
  if p_kind <> 'batch' then
    insert into public.evidence_links (evidence_id, risk_id, control_id, plan_id, event_id, ro_item_id, ro_plan_id, purpose, pending, plan_step_id)
      values (v_id, case when p_kind = 'risk' then p_target end, case when p_kind = 'control' then p_target end, case when p_kind = 'plan' then p_target end,
        case when p_kind = 'event' then p_target end, case when p_kind = 'ro_item' then p_target end, case when p_kind = 'ro_plan' then p_target end, p_purpose, v_pending, p_step);
  end if;
  perform public.log_evidence(v_id, 'carga');
  return query select f.id, f.object_path from public.evidence_files f where f.id = v_id;
end $$;

-- A plan updated by the closing of a report takes the report's files, whoever attached them.
create or replace function public.bind_ro_plan_evidence() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if coalesce(current_setting('app.ro_plan_row', true), '') = '' then return null; end if;
  update public.evidence_links set plan_update_id = new.id where plan_id = new.plan_id and purpose = 'update' and not pending and plan_update_id is null
    and evidence_id in (select l.evidence_id from public.evidence_links l where l.ro_plan_id = current_setting('app.ro_plan_row', true)::uuid);
  return null;
end $$;
-- Runs before action_plan_updates_evidence (name order), which checks mandatory evidence.
create trigger action_plan_updates_a_report after insert on public.action_plan_updates for each row execute function public.bind_ro_plan_evidence();

-- Sample organizations can still be reset: their reports go first (approved ones protect their risks from deletion).
alter function public.reset_demo_data() rename to reset_demo_data_core;
create or replace function public.reset_demo_data() returns void language plpgsql security definer set search_path = public as $$
declare oid uuid := public.current_org_id();
begin
  if oid is null or not public.is_org_admin() or oid = public.home_org_id() or not exists (select 1 from public.organizations o where o.id = oid and o.template in ('retail', 'fintech')) then raise exception 'not allowed'; end if;
  delete from public.ro_records where organization_id = oid;
  delete from public.ro_finalized_risks where organization_id = oid;
  delete from public.ro_reports where organization_id = oid;
  delete from public.ro_sequences where organization_id = oid;
  perform public.reset_demo_data_core();
end $$;
revoke execute on function public.reset_demo_data_core(), public.reset_demo_data() from public, anon, authenticated;
grant execute on function public.reset_demo_data() to authenticated, service_role;

-- ===== who may run what =====
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig, p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace and (p.proname like 'ro\_%' or p.proname in ('set_plan_risks', 'plan_serves_visible_risk', 'bind_ro_plan_evidence')) loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to service_role', f.sig);
    if f.proname in ('ro_can_read', 'ro_last_period', 'ro_set_period', 'ro_start', 'ro_save_item', 'ro_save_plan', 'ro_mark_pt', 'ro_problems', 'ro_submit', 'ro_cancel', 'ro_take', 'ro_review_item', 'ro_accept_pt', 'ro_return',
        'ro_rebase_item', 'ro_approve', 'ro_factor_code', 'ro_score', 'set_plan_risks', 'plan_serves_visible_risk') then
      execute format('grant execute on function %s to authenticated', f.sig);
    end if;
  end loop;
end $$;
