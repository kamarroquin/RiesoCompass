-- PRISMA phase 2 (RF-10): documentary evidence for risks, controls, action plans and events.
-- The file itself lives in the private Storage bucket "evidencias", which only the app's server reaches. These tables hold its
-- metadata, exact context, permissions and log. A file is attached first ("pending", seen only by who attached it) and is bound
-- to the movement it supports inside that movement's own transaction, by triggers, so the audited functions stay as they were.

-- ===== settings =====
create table public.evidence_settings (
  organization_id uuid primary key default public.current_org_id() references public.organizations(id) on delete cascade,
  max_mb integer not null default 5 check (max_mb between 1 and 5),
  max_files integer not null default 5 check (max_files between 1 and 20),
  extensions text[] not null default array['pdf', 'xlsx', 'xls', 'docx', 'csv', 'txt', 'jpg', 'jpeg', 'png']
    check (cardinality(extensions) > 0 and extensions <@ array['pdf', 'xlsx', 'xls', 'docx', 'csv', 'txt', 'jpg', 'jpeg', 'png']),
  -- Movements that are refused without at least one usable file. Empty = evidence is always optional.
  required text[] not null default '{}'
    check (required <@ array['risk_change', 'control_change', 'control_execution', 'plan_update', 'plan_step', 'plan_close']),
  updated_at timestamptz not null default now(),
  updated_by uuid
);
comment on column public.evidence_settings.max_mb is 'Up to 5: the gateway accepts 6 MB per request (deploy/gateway.conf). Raise both together.';
create or replace function public.touch_evidence_settings() returns trigger language plpgsql set search_path = public as $$
begin new.updated_at := now(); new.updated_by := auth.uid(); return new; end $$;
create trigger evidence_settings_touch before insert or update on public.evidence_settings for each row execute function public.touch_evidence_settings();
revoke all on public.evidence_settings from public, anon, authenticated;
grant select, insert, update on public.evidence_settings to authenticated;
grant all on public.evidence_settings to service_role;
alter table public.evidence_settings enable row level security;
create policy "read evidence settings" on public.evidence_settings for select to authenticated using (organization_id = (select public.current_org_id()));
create policy "admin insert evidence settings" on public.evidence_settings for insert to authenticated
  with check (organization_id = (select public.current_org_id()) and (select public.is_org_admin()));
create policy "admin update evidence settings" on public.evidence_settings for update to authenticated
  using (organization_id = (select public.current_org_id()) and (select public.is_org_admin())) with check (organization_id = (select public.current_org_id()));

-- ===== control movements: creation, changes, executions and effectiveness reviews (controls had no history of their own) =====
create table public.control_movements (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  control_id uuid not null references public.controls(id) on delete cascade,
  kind text not null check (kind in ('created', 'changed', 'execution', 'review')),
  occurred_on date not null default current_date,
  note text not null default '',
  result text check (result in ('cumplido', 'parcial', 'no_cumplido')),
  area_id uuid references public.areas(id) on delete set null,
  actor uuid,
  actor_name text,
  created_at timestamptz not null default now()
);
create index control_movements_control_idx on public.control_movements (control_id, created_at desc);
create index control_movements_org_idx on public.control_movements (organization_id);

-- ===== files =====
create table public.evidence_files (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  object_path text not null unique,
  original_name text not null check (char_length(original_name) between 1 and 200),
  extension text not null,
  size_bytes integer not null check (size_bytes > 0),
  sha256 text,
  note text check (char_length(note) <= 500),
  -- pending: being received; quarantine: stored, waiting for a clean scan; ready: usable; rejected: failed a check;
  -- discarded: removed before it was sent; voided: annulled by Risk, kept.
  status text not null default 'pending' check (status in ('pending', 'quarantine', 'ready', 'rejected', 'discarded', 'voided')),
  scan text check (scan in ('limpio', 'omitido', 'pendiente', 'infectado')),
  status_note text,
  -- An event report has no row yet while it is written: its files wait under the form's batch id.
  batch uuid,
  -- Department of who attached it: other people of that department may see evidence of a shared control or an event.
  area_id uuid references public.areas(id) on delete set null,
  uploaded_by uuid not null,
  uploaded_by_name text,
  review text check (review in ('verificada', 'observada')),
  review_note text,
  reviewed_by_name text,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);
create index evidence_files_org_idx on public.evidence_files (organization_id);
create index evidence_files_batch_idx on public.evidence_files (batch) where batch is not null;

create table public.evidence_links (
  id uuid primary key default gen_random_uuid(),
  evidence_id uuid not null references public.evidence_files(id) on delete cascade,
  risk_id uuid references public.risks(id) on delete cascade,
  control_id uuid references public.controls(id) on delete cascade,
  plan_id uuid references public.action_plans(id) on delete cascade,
  event_id uuid references public.events(id) on delete cascade,
  purpose text not null check (purpose in ('general', 'change', 'execution', 'review', 'update', 'step')),
  -- True until the movement it supports is recorded.
  pending boolean not null default false,
  risk_change_id uuid references public.risk_changes(id) on delete cascade,
  control_movement_id uuid references public.control_movements(id) on delete cascade,
  plan_update_id uuid references public.action_plan_updates(id) on delete cascade,
  plan_step_id uuid references public.action_plan_steps(id) on delete cascade,
  created_at timestamptz not null default now(),
  check (num_nonnulls(risk_id, control_id, plan_id, event_id) = 1),
  check (risk_change_id is null or risk_id is not null),
  check (control_movement_id is null or control_id is not null),
  check ((plan_update_id is null and plan_step_id is null) or plan_id is not null)
);
create index evidence_links_evidence_idx on public.evidence_links (evidence_id);
create index evidence_links_risk_idx on public.evidence_links (risk_id) where risk_id is not null;
create index evidence_links_control_idx on public.evidence_links (control_id) where control_id is not null;
create index evidence_links_plan_idx on public.evidence_links (plan_id) where plan_id is not null;
create index evidence_links_event_idx on public.evidence_links (event_id) where event_id is not null;

create table public.evidence_log (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  -- No foreign key: the log outlives what it describes.
  evidence_id uuid not null,
  action text not null,
  actor uuid,
  actor_name text,
  note text,
  created_at timestamptz not null default now()
);
create index evidence_log_evidence_idx on public.evidence_log (evidence_id, id);
create index evidence_log_org_idx on public.evidence_log (organization_id, id);

alter table public.events add column evidence_batch uuid;

-- ===== who sees what =====
create or replace function public.log_evidence(_id uuid, _action text, _note text default null) returns void language sql security definer set search_path = public as $$
  insert into public.evidence_log (organization_id, evidence_id, action, actor, actor_name, note)
  select f.organization_id, f.id, _action, auth.uid(), (select coalesce(nullif(btrim(p.full_name), ''), p.email) from public.profiles p where p.id = auth.uid()), left(_note, 500)
  from public.evidence_files f where f.id = _id
$$;

-- Belonging to the organization is not enough. Risk staff see what was sent; an owner sees evidence of risks of their department,
-- of plans they are responsible for or whose risk is theirs, and, for shared controls and events, what their own department
-- attached. Linking a control or an event to another risk opens nothing. A pending file is seen only by who attached it.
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
        ))))
    ))
$$;

-- Whether the caller may attach to a record.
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
    else false end
$$;

revoke all on public.evidence_files, public.evidence_links, public.evidence_log, public.control_movements from public, anon, authenticated;
grant select on public.evidence_files, public.evidence_links, public.evidence_log, public.control_movements to authenticated;
grant all on public.evidence_files, public.evidence_links, public.evidence_log, public.control_movements to service_role;
alter table public.evidence_files enable row level security;
alter table public.evidence_links enable row level security;
alter table public.evidence_log enable row level security;
alter table public.control_movements enable row level security;
create policy "read evidence" on public.evidence_files for select to authenticated using (organization_id = (select public.current_org_id()) and public.can_see_evidence(id));
create policy "read evidence links" on public.evidence_links for select to authenticated using (public.can_see_evidence(evidence_id));
create policy "staff read evidence log" on public.evidence_log for select to authenticated using (organization_id = (select public.current_org_id()) and (select public.is_org_staff()));
create policy "read control movements" on public.control_movements for select to authenticated
  using (organization_id = (select public.current_org_id()) and ((select public.is_org_staff()) or actor = (select auth.uid()) or area_id = (select public.user_area_id())));

-- ===== attaching =====
create or replace function public.evidence_config() returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce((select jsonb_build_object('max_mb', s.max_mb, 'max_files', s.max_files, 'extensions', s.extensions, 'required', s.required)
      from public.evidence_settings s where s.organization_id = public.current_org_id()),
    jsonb_build_object('max_mb', 5, 'max_files', 5, 'extensions', array['pdf', 'xlsx', 'xls', 'docx', 'csv', 'txt', 'jpg', 'jpeg', 'png'], 'required', array[]::text[]))
$$;

-- Step 1 of an upload, as the user: checks permission and limits and reserves an opaque path. The server then checks the content.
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
         or (p_kind = 'plan' and p_purpose in ('general', 'update', 'step')) or (p_kind = 'event' and p_purpose = 'general')) then
      raise exception 'invalid input';
    end if;
    if (p_purpose = 'step') <> (p_step is not null) or (p_step is not null and not exists (select 1 from public.action_plan_steps s where s.id = p_step and s.plan_id = p_target)) then
      raise exception 'invalid input';
    end if;
    v_pending := p_purpose <> 'general';
    select count(*) into n from public.evidence_links l join public.evidence_files f on f.id = l.evidence_id
      where v_pending and l.pending and f.uploaded_by = uid and l.purpose = p_purpose and coalesce(l.risk_id, l.control_id, l.plan_id) = p_target
        and l.plan_step_id is not distinct from p_step and f.status in ('pending', 'quarantine', 'ready');
  end if;
  if n >= (cfg ->> 'max_files')::integer then raise exception 'evidence: too many files'; end if;

  insert into public.evidence_files (id, organization_id, object_path, original_name, extension, size_bytes, note, batch, area_id, uploaded_by, uploaded_by_name)
    values (v_id, org, gen_random_uuid()::text || '/' || gen_random_uuid()::text || '.' || v_ext, v_name, v_ext, p_size, nullif(left(btrim(coalesce(p_note, '')), 500), ''),
      case when p_kind = 'batch' then p_target end, public.user_area_id(), uid, (select coalesce(nullif(btrim(p.full_name), ''), p.email) from public.profiles p where p.id = uid));
  if p_kind <> 'batch' then
    insert into public.evidence_links (evidence_id, risk_id, control_id, plan_id, event_id, purpose, pending, plan_step_id)
      values (v_id, case when p_kind = 'risk' then p_target end, case when p_kind = 'control' then p_target end, case when p_kind = 'plan' then p_target end,
        case when p_kind = 'event' then p_target end, p_purpose, v_pending, p_step);
  end if;
  perform public.log_evidence(v_id, 'carga');
  return query select f.id, f.object_path from public.evidence_files f where f.id = v_id;
end $$;

-- Step 2, only the server (service role): the outcome of the content check, the scan and the storage of the file.
create or replace function public.evidence_finish(p_id uuid, p_status text, p_sha256 text default null, p_scan text default null, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare f public.evidence_files;
begin
  select * into f from public.evidence_files where id = p_id for update;
  if not found or f.status not in ('pending', 'quarantine') then raise exception 'evidence is not waiting'; end if;
  if p_status not in ('ready', 'quarantine', 'rejected') then raise exception 'invalid input'; end if;
  if p_status <> 'rejected' and coalesce(p_sha256, f.sha256) !~ '^[0-9a-f]{64}$' then raise exception 'hash required'; end if;
  if p_status = 'ready' and coalesce(p_scan, '') not in ('limpio', 'omitido') then raise exception 'scan required'; end if;
  update public.evidence_files set status = p_status, sha256 = coalesce(p_sha256, sha256), scan = p_scan, status_note = left(p_note, 300) where id = p_id;
  perform public.log_evidence(p_id, case p_status when 'ready' then 'disponible' when 'quarantine' then 'cuarentena' else 'rechazo' end, coalesce(p_note, p_scan));
end $$;

-- Before a download, as the user: checks the current permission, records it and gives the server the path.
create or replace function public.evidence_open(p_id uuid) returns table (object_path text, original_name text, extension text, sha256 text)
language plpgsql security definer set search_path = public as $$
begin
  if not public.can_see_evidence(p_id) then raise exception 'not allowed'; end if;
  if not exists (select 1 from public.evidence_files f where f.id = p_id and f.status = 'ready') then raise exception 'evidence: not available'; end if;
  perform public.log_evidence(p_id, 'descarga');
  return query select f.object_path, f.original_name, f.extension, f.sha256 from public.evidence_files f where f.id = p_id;
end $$;

-- A quarantined file whose scan may be tried again.
create or replace function public.evidence_rescan(p_id uuid) returns table (object_path text) language plpgsql security definer set search_path = public as $$
begin
  if not public.can_see_evidence(p_id) then raise exception 'not allowed'; end if;
  return query select f.object_path from public.evidence_files f where f.id = p_id and f.status = 'quarantine';
end $$;

-- Who attached a file may take it back only before the movement is sent.
create or replace function public.evidence_discard(p_id uuid) returns text language plpgsql security definer set search_path = public as $$
declare f public.evidence_files;
begin
  select * into f from public.evidence_files where id = p_id and uploaded_by = auth.uid() and organization_id = public.current_org_id() for update;
  if not found or f.status in ('discarded', 'voided') or exists (select 1 from public.evidence_links l where l.evidence_id = f.id and not l.pending) then
    raise exception 'evidence: already sent';
  end if;
  update public.evidence_files set status = 'discarded' where id = f.id;
  delete from public.evidence_links where evidence_id = f.id;
  perform public.log_evidence(f.id, 'retiro');
  return f.object_path;
end $$;

-- Sent evidence is never replaced or deleted: Risk annuls it with a reason and the file is kept.
create or replace function public.evidence_void(p_id uuid, p_reason text) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_org_staff() or not public.can_see_evidence(p_id) then raise exception 'not allowed'; end if;
  if nullif(btrim(coalesce(p_reason, '')), '') is null then raise exception 'change reason required'; end if;
  update public.evidence_files set status = 'voided', status_note = left(btrim(p_reason), 300) where id = p_id and status in ('ready', 'quarantine')
    and exists (select 1 from public.evidence_links l where l.evidence_id = p_id and not l.pending);
  if not found then raise exception 'evidence: not available'; end if;
  perform public.log_evidence(p_id, 'anulacion', p_reason);
end $$;

create or replace function public.evidence_review(p_id uuid, p_review text, p_note text default null) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_org_staff() or not public.can_see_evidence(p_id) then raise exception 'not allowed'; end if;
  if p_review not in ('verificada', 'observada') then raise exception 'invalid input'; end if;
  if p_review = 'observada' and nullif(btrim(coalesce(p_note, '')), '') is null then raise exception 'note required'; end if;
  -- Nobody verifies the evidence they attached.
  if exists (select 1 from public.evidence_files f where f.id = p_id and f.uploaded_by = auth.uid()) then raise exception 'evidence: own file'; end if;
  update public.evidence_files set review = p_review, review_note = nullif(left(btrim(coalesce(p_note, '')), 500), ''), reviewed_at = now(),
    reviewed_by_name = (select coalesce(nullif(btrim(p.full_name), ''), p.email) from public.profiles p where p.id = auth.uid())
    where id = p_id and status = 'ready';
  if not found then raise exception 'evidence: not available'; end if;
  perform public.log_evidence(p_id, p_review, p_note);
end $$;

-- ===== binding to the movement, in its own transaction =====
create or replace function public.evidence_required(_org uuid, _movement text) returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select _movement = any (s.required) from public.evidence_settings s where s.organization_id = _org), false)
$$;

create or replace function public.bind_risk_change_evidence() returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- Taking or reassigning the risk and edits to a shared control are logged here too; they are not the user's change.
  if jsonb_typeof(new.details) = 'array' and jsonb_array_length(new.details) > 0
     and not exists (select 1 from jsonb_array_elements(new.details) d where d ->> 'field' not in ('assigned', 'control_edit', 'control_migrated')) then return null; end if;
  update public.evidence_links l set pending = false, risk_change_id = new.id from public.evidence_files f
    where f.id = l.evidence_id and l.risk_id = new.risk_id and l.purpose = 'change' and l.pending and f.uploaded_by = auth.uid() and f.status in ('ready', 'quarantine');
  return null;
end $$;
create trigger risk_changes_evidence after insert on public.risk_changes for each row execute function public.bind_risk_change_evidence();

-- Submitting or validating a risk. An owner's own draft edits write no history row, so the files are filed here in that case.
create or replace function public.check_risk_evidence() returns trigger language plpgsql security definer set search_path = public as $$
declare v_since timestamptz;
begin
  if new.status is not distinct from old.status or new.status not in ('enviado', 'validado') or coalesce(current_setting('app.matrix_import', true), '') = '1' then return null; end if;
  update public.evidence_links l set pending = false from public.evidence_files f
    where f.id = l.evidence_id and l.risk_id = new.id and l.purpose = 'change' and l.pending and f.uploaded_by = auth.uid() and f.status in ('ready', 'quarantine');
  if public.evidence_required(new.organization_id, 'risk_change') then
    -- Only evidence attached after the previous validation supports this one.
    select max(c.created_at) into v_since from public.risk_changes c where c.risk_id = new.id and c.created_at < now()
      and exists (select 1 from jsonb_array_elements(case when jsonb_typeof(c.details) = 'array' then c.details else '[]'::jsonb end) d where d ->> 'field' = 'status' and d ->> 'new' = 'validado');
    if not exists (select 1 from public.evidence_links l join public.evidence_files f on f.id = l.evidence_id
        where l.risk_id = new.id and l.purpose = 'change' and not l.pending and f.status = 'ready' and f.created_at > coalesce(v_since, '-infinity')) then
      raise exception 'evidence required';
    end if;
  end if;
  return null;
end $$;
create trigger risks_evidence after update on public.risks for each row execute function public.check_risk_evidence();

create or replace function public.log_control_movement() returns trigger language plpgsql security definer set search_path = public as $$
declare v_parts text[] := '{}'; o jsonb; n jsonb; k text; v_note text; v_id uuid;
begin
  if tg_op = 'UPDATE' then
    o := to_jsonb(old); n := to_jsonb(new);
    foreach k in array array['code', 'name', 'description', 'supervisor', 'management_unit_id', 'd_responsable', 'd_mejora', 'd_finalidad', 'd_ejecucion', 'd_frecuencia', 'd_evidencia', 'mit_probability', 'mit_impact', 'e_eventos', 'e_diseno', 'e_evidencia', 'active'] loop
      if (o -> k) is distinct from (n -> k) then
        v_parts := v_parts || (case k when 'code' then 'Código' when 'name' then 'Nombre' when 'description' then 'Descripción' when 'supervisor' then 'Supervisa' when 'management_unit_id' then 'Gerencia'
          when 'active' then 'Activo' else public.control_label(k) end);
      end if;
    end loop;
    if cardinality(v_parts) = 0 then return null; end if;
  end if;
  v_note := concat_ws(' — ', nullif(left(coalesce(current_setting('app.control_reason', true), ''), 1000), ''), nullif(array_to_string(v_parts, ', '), ''));
  insert into public.control_movements (organization_id, control_id, kind, note, area_id, actor, actor_name)
    values (new.organization_id, new.id, case when tg_op = 'INSERT' then 'created' else 'changed' end, v_note, public.user_area_id(), auth.uid(),
      (select coalesce(nullif(btrim(p.full_name), ''), p.email) from public.profiles p where p.id = auth.uid()))
    returning id into v_id;
  return null;
end $$;
create trigger controls_movement after insert or update on public.controls for each row when (new.organization_id is not null) execute function public.log_control_movement();

create or replace function public.bind_control_evidence() returns trigger language plpgsql security definer set search_path = public as $$
declare v_purpose text := case new.kind when 'changed' then 'change' when 'execution' then 'execution' when 'review' then 'review' end;
begin
  if v_purpose is null or coalesce(current_setting('app.matrix_import', true), '') = '1' then return null; end if;
  update public.evidence_links l set pending = false, control_movement_id = new.id from public.evidence_files f
    where f.id = l.evidence_id and l.control_id = new.control_id and l.purpose = v_purpose and l.pending and f.uploaded_by = auth.uid() and f.status in ('ready', 'quarantine');
  if ((new.kind = 'changed' and public.evidence_required(new.organization_id, 'control_change')) or (new.kind in ('execution', 'review') and public.evidence_required(new.organization_id, 'control_execution')))
     and not exists (select 1 from public.evidence_links l join public.evidence_files f on f.id = l.evidence_id where l.control_movement_id = new.id and f.status = 'ready') then
    raise exception 'evidence required';
  end if;
  return null;
end $$;
create trigger control_movements_evidence after insert on public.control_movements for each row execute function public.bind_control_evidence();

-- Records that a control was carried out, or that its effectiveness was checked. It never changes the control's rating.
create or replace function public.add_control_movement(p_control uuid, p_kind text, p_date date, p_note text, p_result text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if auth.uid() is null or not public.can_attach_evidence('control', p_control) then raise exception 'not allowed'; end if;
  if p_kind not in ('execution', 'review') then raise exception 'invalid input'; end if;
  if p_kind = 'review' and not public.is_org_staff() then raise exception 'not allowed'; end if;
  if p_date is null or p_date > (now() at time zone 'America/Guatemala')::date then raise exception 'invalid date'; end if;
  if nullif(btrim(coalesce(p_note, '')), '') is null then raise exception 'note required'; end if;
  insert into public.control_movements (organization_id, control_id, kind, occurred_on, note, result, area_id, actor, actor_name)
    values (public.current_org_id(), p_control, p_kind, p_date, left(btrim(p_note), 1000), p_result, public.user_area_id(), auth.uid(),
      (select coalesce(nullif(btrim(p.full_name), ''), p.email) from public.profiles p where p.id = auth.uid()))
    returning id into v_id;
  return v_id;
end $$;

-- save_control keeps its rules unchanged; this wrapper only lets the movement above record the reason.
alter function public.save_control(uuid, jsonb, text) rename to save_control_core;
create or replace function public.save_control(p_control uuid default null, p_fields jsonb default '{}'::jsonb, p_reason text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  perform set_config('app.control_reason', coalesce(p_reason, ''), true);
  v_id := public.save_control_core(p_control, p_fields, p_reason);
  perform set_config('app.control_reason', '', true);
  return v_id;
end $$;

create or replace function public.bind_step_evidence() returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- A stage added, verified or sent back is logged in action_plan_updates too: that row is not a progress note.
  if tg_op = 'INSERT' or new.done_at is null or old.done_at is not null then
    perform set_config('app.plan_step_other', '1', true);
    return null;
  end if;
  -- set_plan_step writes the plan's log row right after this one; it takes the files from here.
  perform set_config('app.plan_step_done', new.id::text, true);
  update public.evidence_links l set pending = false from public.evidence_files f
    where f.id = l.evidence_id and l.plan_step_id = new.id and l.pending and f.uploaded_by = auth.uid() and f.status in ('ready', 'quarantine');
  if public.evidence_required(new.organization_id, 'plan_step')
     and not exists (select 1 from public.evidence_links l join public.evidence_files f on f.id = l.evidence_id
       where l.plan_step_id = new.id and not l.pending and l.plan_update_id is null and f.status = 'ready') then
    raise exception 'evidence required';
  end if;
  return null;
end $$;
create trigger action_plan_steps_evidence after insert or update on public.action_plan_steps for each row execute function public.bind_step_evidence();

create or replace function public.bind_plan_update_evidence() returns trigger language plpgsql security definer set search_path = public as $$
declare v_step uuid := nullif(current_setting('app.plan_step_done', true), '')::uuid; v_org uuid; v_first boolean; v_ok boolean;
begin
  if v_step is not null then
    update public.evidence_links set plan_update_id = new.id where plan_step_id = v_step and not pending and plan_update_id is null;
    perform set_config('app.plan_step_done', '', true);
    return null;
  end if;
  if coalesce(current_setting('app.plan_step_other', true), '') = '1' then
    perform set_config('app.plan_step_other', '', true);
    return null;
  end if;
  select not exists (select 1 from public.action_plan_updates u where u.plan_id = new.plan_id and u.id <> new.id) into v_first;
  if v_first then return null; end if;
  update public.evidence_links l set pending = false, plan_update_id = new.id from public.evidence_files f
    where f.id = l.evidence_id and l.plan_id = new.plan_id and l.purpose = 'update' and l.pending and f.uploaded_by = auth.uid() and f.status in ('ready', 'quarantine');
  select organization_id into v_org from public.action_plans where id = new.plan_id;
  select exists (select 1 from public.evidence_links l join public.evidence_files f on f.id = l.evidence_id where l.plan_update_id = new.id and f.status = 'ready') into v_ok;
  if not v_ok and ((new.status = 'completado' and public.evidence_required(v_org, 'plan_close')) or (new.status <> 'completado' and public.evidence_required(v_org, 'plan_update'))) then
    raise exception 'evidence required';
  end if;
  return null;
end $$;
create trigger action_plan_updates_evidence after insert on public.action_plan_updates for each row execute function public.bind_plan_update_evidence();

create or replace function public.bind_event_evidence() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.evidence_batch is null then return null; end if;
  insert into public.evidence_links (evidence_id, event_id, purpose)
    select f.id, new.id, 'general' from public.evidence_files f
    where f.batch = new.evidence_batch and f.uploaded_by = auth.uid() and f.organization_id = new.organization_id and f.status in ('ready', 'quarantine')
      and not exists (select 1 from public.evidence_links l where l.evidence_id = f.id);
  return null;
end $$;
create trigger events_evidence after insert on public.events for each row execute function public.bind_event_evidence();

-- ===== who may run what =====
revoke execute on function public.log_evidence(uuid, text, text), public.evidence_finish(uuid, text, text, text, text), public.save_control_core(uuid, jsonb, text),
  public.evidence_required(uuid, text), public.bind_risk_change_evidence(), public.check_risk_evidence(), public.log_control_movement(), public.bind_control_evidence(),
  public.bind_step_evidence(), public.bind_plan_update_evidence(), public.bind_event_evidence(), public.touch_evidence_settings() from public, anon, authenticated;
grant execute on function public.evidence_finish(uuid, text, text, text, text) to service_role;
revoke execute on function public.can_see_evidence(uuid), public.can_attach_evidence(text, uuid), public.evidence_config(), public.evidence_open(uuid), public.evidence_rescan(uuid), public.evidence_discard(uuid),
  public.evidence_begin(text, uuid, text, text, integer, text, uuid), public.evidence_void(uuid, text), public.evidence_review(uuid, text, text),
  public.add_control_movement(uuid, text, date, text, text), public.save_control(uuid, jsonb, text) from public, anon;
grant execute on function public.can_see_evidence(uuid), public.can_attach_evidence(text, uuid), public.evidence_config(), public.evidence_open(uuid), public.evidence_rescan(uuid), public.evidence_discard(uuid),
  public.evidence_begin(text, uuid, text, text, integer, text, uuid), public.evidence_void(uuid, text), public.evidence_review(uuid, text, text),
  public.add_control_movement(uuid, text, date, text, text), public.save_control(uuid, jsonb, text) to authenticated, service_role;
