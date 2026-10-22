CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

-- Imported function bodies retain textual references to their former schema.
DO $migration$
DECLARE routine record;
BEGIN
    FOR routine IN
        SELECT p.oid, pg_get_functiondef(p.oid) AS definition
        FROM pg_proc p
        WHERE p.pronamespace = 'stash'::regnamespace
          AND p.prokind IN ('f', 'p') AND p.prosrc LIKE '%public.%'
    LOOP
        EXECUTE replace(routine.definition, 'public.', 'stash.');
    END LOOP;
END
$migration$;

DO $roles$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'stash_app') THEN
        CREATE ROLE stash_app NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
    END IF;
END
$roles$;

REVOKE ALL ON SCHEMA stash FROM PUBLIC;
REVOKE ALL ON ALL TABLES IN SCHEMA stash FROM PUBLIC;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA stash FROM PUBLIC;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA stash FROM PUBLIC;
GRANT USAGE ON SCHEMA stash, extensions TO stash_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA stash TO stash_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA stash TO stash_app;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA stash TO stash_app;
GRANT EXECUTE ON FUNCTION extensions.gen_random_bytes(integer) TO stash_app;
REVOKE ALL ON stash.schema_migration FROM stash_app;

-- Only trusted server processes join this role. API repositories enforce owner
-- constraints; database credentials are never issued to browsers or end users.
DO $policies$
DECLARE relation record;
BEGIN
    FOR relation IN
        SELECT tablename FROM pg_tables WHERE schemaname = 'stash'
          AND tablename <> 'schema_migration'
    LOOP
        EXECUTE format('CREATE POLICY stash_server_access ON stash.%I TO stash_app USING (true) WITH CHECK (true)', relation.tablename);
    END LOOP;
END
$policies$;

ALTER DEFAULT PRIVILEGES IN SCHEMA stash REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
ALTER DEFAULT PRIVILEGES IN SCHEMA stash GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO stash_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA stash GRANT USAGE, SELECT ON SEQUENCES TO stash_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA stash GRANT EXECUTE ON FUNCTIONS TO stash_app;
