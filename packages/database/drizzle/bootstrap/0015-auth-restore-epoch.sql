-- Authentication can observe the current restore generation without reading its
-- private operation marker or acquiring database-owner credentials.
ALTER TABLE stash.recovery_commit
    ADD COLUMN auth_epoch uuid NOT NULL DEFAULT pg_catalog.gen_random_uuid();

CREATE FUNCTION stash.auth_restore_epoch() RETURNS text
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = pg_catalog
    AS $$
        SELECT auth_epoch::text
        FROM stash.recovery_commit WHERE singleton
    $$;
REVOKE ALL ON FUNCTION stash.auth_restore_epoch() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION stash.auth_restore_epoch() TO stash_app;
