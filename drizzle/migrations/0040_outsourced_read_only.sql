-- Outsourced services, decided by the bank on 22 Dec 2026: only Risk (administrators and analysts) makes evaluations; process owners
-- read the finished ones of their management unit. The methodology is no longer marked as beta.
create or replace function public.tp_can_edit(_e public.tp_evaluations) returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(_e.organization_id = public.current_org_id() and _e.status <> 'cancelled' and public.is_org_staff()
    -- Once a later evaluation is finished, the earlier one is history.
    and not exists (select 1 from public.tp_evaluations n where n.service_id = _e.service_id and n.number > _e.number and n.status = 'completed'), false)
$$;
-- Used by tp_start and tp_save: whoever is not Risk stops here.
create or replace function public.tp_unit_name(_unit uuid) returns text language plpgsql stable security definer set search_path = public as $$
declare v text;
begin
  if not public.is_org_staff() then raise exception 'not allowed'; end if;
  select name into v from public.management_units where id = _unit and organization_id = public.current_org_id();
  if v is null then raise exception 'tp: unit'; end if;
  return v;
end $$;
alter policy "read tp evaluations" on public.tp_evaluations using (organization_id = (select public.current_org_id()) and ((select public.is_org_staff()) or (status = 'completed' and management_unit_id = (select public.tp_my_unit()))));
alter policy "read tp services" on public.tp_services using (organization_id = (select public.current_org_id()) and ((select public.is_org_staff()) or id in (select e.service_id from public.tp_evaluations e)));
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
          or exists (select 1 from public.tp_evaluations e where e.id = l.tp_evaluation_id and e.status = 'completed' and e.management_unit_id = public.tp_my_unit())
        ))))
    ))
$$;

update public.tp_params set note = 'Excel EVALUACIÓN DE CRITICIDAD' where version = 1 and note = 'Excel EVALUACIÓN DE CRITICIDAD, beta 0.1';
create or replace function public.tp_seed_params() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.tp_params (organization_id, version, data, note) values (new.id, 1, public.tp_default_params(), 'Excel EVALUACIÓN DE CRITICIDAD') on conflict do nothing;
  return null;
end $$;
