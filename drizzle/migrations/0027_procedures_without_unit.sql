alter table public.processes drop constraint if exists processes_area_or_unit;
alter table public.processes add constraint processes_area_or_unit
  check (area_id is not null or management_unit_id is not null or source_unit is not null);