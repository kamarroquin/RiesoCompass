-- Lets Supabase Storage log in to this database. Runs on every `up` before Storage starts (service storage-role), as the image's
-- administrator, so it also works on a database created before Storage was added. Safe to repeat; it changes no data.
\set pgpass `echo "$POSTGRES_PASSWORD"`
select 'create role supabase_storage_admin noinherit createrole login' where not exists (select 1 from pg_roles where rolname = 'supabase_storage_admin') \gexec
alter user supabase_storage_admin with login password :'pgpass';
create schema if not exists storage authorization supabase_storage_admin;
grant all on schema storage to supabase_storage_admin;
grant create on database postgres to supabase_storage_admin;
grant usage on schema storage to service_role;
grant service_role to supabase_storage_admin;
-- Only the server's key reaches the files: users never get rights on Storage's tables.
alter default privileges for role supabase_storage_admin in schema storage grant all on tables to service_role;
alter default privileges for role supabase_storage_admin in schema storage grant all on functions to service_role;
grant all on all tables in schema storage to service_role;
-- pg_dump runs as postgres.
grant usage on schema storage to postgres;
alter default privileges for role supabase_storage_admin in schema storage grant select on tables to postgres;
alter default privileges for role supabase_storage_admin in schema storage grant select on sequences to postgres;
grant select on all tables in schema storage to postgres;
