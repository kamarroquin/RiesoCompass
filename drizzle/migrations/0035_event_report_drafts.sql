create table public.event_drafts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null default public.current_org_id() references public.organizations(id) on delete cascade,
  user_id uuid not null default auth.uid(),
  risk_id uuid references public.risks(id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index event_drafts_user_idx on public.event_drafts (user_id, updated_at desc);
create index event_drafts_org_idx on public.event_drafts (organization_id);
create index event_drafts_risk_idx on public.event_drafts (risk_id);
grant select, insert, update, delete on public.event_drafts to authenticated;
alter table public.event_drafts enable row level security;
create policy "read own event drafts" on public.event_drafts for select to authenticated
  using (user_id = (select auth.uid()) and organization_id = (select public.current_org_id()));
create policy "insert own event drafts" on public.event_drafts for insert to authenticated
  with check (user_id = (select auth.uid()) and organization_id = (select public.current_org_id()) and pg_column_size(data) < 60000);
create policy "update own event drafts" on public.event_drafts for update to authenticated
  using (user_id = (select auth.uid()) and organization_id = (select public.current_org_id()))
  with check (user_id = (select auth.uid()) and organization_id = (select public.current_org_id()) and pg_column_size(data) < 60000);
create policy "delete own event drafts" on public.event_drafts for delete to authenticated
  using (user_id = (select auth.uid()) and organization_id = (select public.current_org_id()));

create index matrix_update_decisions_risk_idx on public.matrix_update_decisions (risk_id);
create index matrix_update_decisions_org_idx on public.matrix_update_decisions (organization_id);