-- 1. Companies hidden behind one setting ------------------------------------------------------------
alter table public.organizations
  add column companies_enabled boolean not null default false,
  add column password_max_age_days integer;
alter table public.organizations add constraint organizations_password_max_age_check
  check (password_max_age_days is null or password_max_age_days between 1 and 3650);

-- Whether the active organization rates each company with its own scale set.
create or replace function public.companies_enabled() returns boolean
language sql stable security definer set search_path to 'public' as $$
  select coalesce((select o.companies_enabled from public.organizations o where o.id = public.current_org_id()), false)
$$;
revoke all on function public.companies_enabled() from public, anon;
grant execute on function public.companies_enabled() to authenticated;

-- With companies off, every management unit uses the default company's scale set.
create or replace function public.risk_scale(_org uuid, _unit uuid) returns jsonb
language sql stable security definer set search_path to 'public' as $$
  select s.config from public.scale_sets s
  where s.organization_id = _org and s.company_id = coalesce(
    (select u.company_id from public.management_units u join public.organizations o on o.id = u.organization_id
      where u.id = _unit and u.organization_id = _org and o.companies_enabled),
    (select c.id from public.companies c where c.organization_id = _org and c.is_default))
$$;

create or replace function public.check_unit_company() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  -- With companies off, a new management unit gets the default company (no company of its own).
  if tg_op = 'INSERT' and not coalesce((select o.companies_enabled from public.organizations o where o.id = new.organization_id), false) then
    new.company_id := null;
  end if;
  if new.company_id is not null and not exists (select 1 from public.companies c where c.id = new.company_id and c.organization_id = new.organization_id) then
    raise exception 'company not found in this organization';
  end if;
  return new;
end $$;
drop trigger if exists management_units_check on public.management_units;
create trigger management_units_check before insert or update on public.management_units
  for each row execute function public.check_unit_company();

-- 2. Alerts: archive -----------------------------------------------------------------------------------
alter table public.notifications add column archived_at timestamptz;
create index notifications_unread_idx on public.notifications (user_id) where not read and archived_at is null;

-- 4. Procedures whose management unit is not in the structure list -------------------------------------
alter table public.processes add column source_unit text;

create or replace function public.import_procedures(p_rows jsonb, p_dry_run boolean default false) returns jsonb
language plpgsql security definer set search_path to 'public' set statement_timeout to '180s' as $$
declare
  v_org uuid := public.current_org_id(); v_row jsonb; v_i int := 0; v_ins int := 0; v_upd int := 0; v_same int := 0; v_nounit int := 0;
  v_skip jsonb := '[]'::jsonb; v_res jsonb; v_code text; v_name text; v_old text; v_un text; v_dn text; v_src text;
  v_uid uuid; v_aid uuid; v_au uuid; v_p public.processes;
begin
  if v_org is null or not public.is_org_admin() then raise exception 'not allowed'; end if;
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) > 5000 then raise exception 'invalid input'; end if;
  begin
    for v_row in select t.value from jsonb_array_elements(p_rows) t loop
      v_i := v_i + 1; v_uid := null; v_aid := null; v_au := null; v_src := null;
      v_code := left(public.clean_text(v_row ->> 'code'), 60);
      v_name := left(public.clean_text(v_row ->> 'name'), 300);
      v_old := left(public.clean_text(v_row ->> 'old_code'), 60);
      v_un := public.clean_text(v_row ->> 'management_unit');
      v_dn := public.clean_text(v_row ->> 'department');
      if v_name is null then
        v_skip := v_skip || jsonb_build_object('row', v_i, 'reason', 'name_required'); continue;
      end if;
      if v_un is not null then
        select u.id into v_uid from public.management_units u where u.organization_id = v_org and public.norm_name(u.name) = public.norm_name(v_un) limit 1;
        -- A unit that is not in the structure list no longer skips the row: the procedure is kept without a unit, with the file's text.
        if v_uid is null then v_src := left(v_un, 200); end if;
      end if;
      if v_dn is not null then
        select a.id, a.management_unit_id into v_aid, v_au from public.areas a
          where a.organization_id = v_org and public.norm_name(a.name) = public.norm_name(v_dn)
          order by (v_uid is not null and a.management_unit_id is not distinct from v_uid) desc limit 1;
        if v_aid is null and v_src is null then
          v_skip := v_skip || jsonb_build_object('row', v_i, 'reason', 'department_not_found', 'value', v_dn,
            'closest', public.closest_name(v_dn, array(select a.name from public.areas a where a.organization_id = v_org)));
          continue;
        end if;
        if v_uid is not null and v_au is not null and v_au <> v_uid then
          v_skip := v_skip || jsonb_build_object('row', v_i, 'reason', 'department_not_in_unit', 'value', v_dn); continue;
        end if;
        v_uid := coalesce(v_uid, v_au);
      end if;
      if v_uid is not null then v_src := null; end if;
      if v_uid is null and v_aid is null and v_src is null then
        v_skip := v_skip || jsonb_build_object('row', v_i, 'reason', 'unit_required'); continue;
      end if;
      if v_code is not null then
        select p.* into v_p from public.processes p where p.organization_id = v_org and p.code = v_code limit 1;
      else
        select p.* into v_p from public.processes p where p.organization_id = v_org and p.code is null
          and public.norm_name(p.name) = public.norm_name(v_name) and p.management_unit_id is not distinct from v_uid
          and (v_uid is not null or public.norm_name(p.source_unit) = public.norm_name(v_src)) limit 1;
      end if;
      if v_p.id is null then
        insert into public.processes (organization_id, area_id, management_unit_id, code, old_code, name, source_unit)
          values (v_org, v_aid, v_uid, v_code, v_old, v_name, v_src);
        v_ins := v_ins + 1;
        if v_uid is null and v_aid is null then v_nounit := v_nounit + 1; end if;
      elsif v_p.name is distinct from v_name or (v_old is not null and v_p.old_code is distinct from v_old)
         or (v_uid is not null and v_p.management_unit_id is distinct from v_uid) or (v_aid is not null and v_p.area_id is distinct from v_aid)
         or (v_p.management_unit_id is null and v_src is not null and v_p.source_unit is distinct from v_src) then
        update public.processes set name = v_name, old_code = coalesce(v_old, old_code),
          management_unit_id = coalesce(v_uid, management_unit_id), area_id = coalesce(v_aid, area_id),
          source_unit = case when coalesce(v_uid, management_unit_id) is null then coalesce(v_src, source_unit) else null end
          where id = v_p.id;
        v_upd := v_upd + 1;
      else
        v_same := v_same + 1;
      end if;
    end loop;
    v_res := jsonb_build_object('inserted', v_ins, 'updated', v_upd, 'unchanged', v_same, 'skipped', v_skip, 'no_unit', v_nounit);
    if p_dry_run then raise exception using errcode = 'LVDRY', message = v_res::text; end if;
  exception when sqlstate 'LVDRY' then v_res := sqlerrm::jsonb;
  end;
  return v_res;
end $$;

-- 5. Password validity ------------------------------------------------------------------------------
alter table public.profiles add column password_changed_at timestamptz not null default now();
update public.profiles p set password_changed_at = u.created_at from auth.users u where u.id = p.id;
grant select (password_changed_at) on public.profiles to authenticated;

-- The date is kept by the database whenever a password is set or changed (change screen, recovery, invitation).
create or replace function public.handle_password_change() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  update public.profiles set password_changed_at = now() where id = new.id;
  return new;
end $$;
revoke all on function public.handle_password_change() from public, anon, authenticated;
drop trigger if exists on_auth_user_password_changed on auth.users;
create trigger on_auth_user_password_changed after update of encrypted_password on auth.users
  for each row when (new.encrypted_password is distinct from old.encrypted_password)
  execute function public.handle_password_change();

-- The password validity of the user's organization, and whether this user's password is older than it.
-- Users who only sign in with Google have no password and are never asked.
create or replace function public.password_status() returns jsonb
language sql stable security definer set search_path to 'public' as $$
  select jsonb_build_object(
    'max_days', o.password_max_age_days,
    'changed_at', p.password_changed_at,
    'has_password', coalesce(u.encrypted_password, '') <> '',
    'expired', o.password_max_age_days is not null and coalesce(u.encrypted_password, '') <> ''
      and p.password_changed_at < now() - make_interval(days => o.password_max_age_days))
  from public.profiles p
  join auth.users u on u.id = p.id
  left join public.organizations o on o.id = coalesce(public.home_org_id(), p.current_org_id)
    and exists (select 1 from public.organization_members m where m.organization_id = o.id and m.user_id = p.id)
  where p.id = auth.uid()
$$;
revoke all on function public.password_status() from public, anon;
grant execute on function public.password_status() to authenticated;

create or replace function public.password_expired() returns boolean
language sql stable security definer set search_path to 'public' as $$
  select coalesce((public.password_status() ->> 'expired')::boolean, false)
$$;
revoke all on function public.password_expired() from public, anon;
grant execute on function public.password_expired() to authenticated;

-- A user whose password has expired has no active organization, so no data, until the password is changed.
create or replace function public.current_org_id() returns uuid
language sql stable security definer set search_path to 'public' as $$
  select case when public.password_expired() then null
  when public.home_org_id() is not null then
    (select m.organization_id from public.organization_members m where m.organization_id = public.home_org_id() and m.user_id = auth.uid())
  else
    (select m.organization_id from public.profiles p join public.organization_members m on m.organization_id = p.current_org_id and m.user_id = p.id where p.id = auth.uid())
  end
$$;