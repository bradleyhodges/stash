set local lock_timeout = '5s';
set local statement_timeout = '30s';

-- These application tables are accessed through the trusted server, not client JWTs.
-- Keep their existing deny-by-default RLS and the separate Auth.js table grants.
revoke all on table public.liability, public.property, public.vehicle, public.user_redbark
    from public, anon, authenticated;
grant all on table public.liability, public.property, public.vehicle, public.user_redbark
    to service_role;

-- Each body uses only PostgreSQL built-ins; no application schema lookup is needed.
-- set_updated_at keeps the Auth.js trigger body and table definitions unchanged.
alter function public.bytea_to_numeric(bytea) set search_path = pg_catalog;
alter function public.to_base32(numeric, integer) set search_path = pg_catalog;
alter function public.set_updated_at() set search_path = pg_catalog;

-- Only the existing DDL event trigger needs this privileged entry point.
revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
grant execute on function public.rls_auto_enable() to service_role;

-- PostgreSQL's implicit PUBLIC function grant is global: a schema-only revoke
-- cannot remove it. Existing functions and their explicit grants are unaffected.
alter default privileges for role postgres revoke execute on functions from public;
alter default privileges for role postgres in schema public
    revoke all on tables from public, anon, authenticated;
alter default privileges for role postgres in schema public
    revoke all on sequences from public, anon, authenticated;
alter default privileges for role postgres in schema public
    revoke execute on functions from public, anon, authenticated;
alter default privileges for role postgres in schema public
    grant all on tables to service_role;
alter default privileges for role postgres in schema public
    grant all on sequences to service_role;
alter default privileges for role postgres in schema public
    grant execute on functions to service_role;

-- supabase_admin is managed by the platform and is not granted to postgres.
-- Application migrations run as postgres; platform-owned defaults are unchanged.
