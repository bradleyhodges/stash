-- The runner verifies the previous ledger before backfilling the installed SHA-512 digests.
ALTER TABLE stash.schema_migration
    ALTER COLUMN sha256 DROP NOT NULL,
    ADD COLUMN sha512 text,
    ADD CONSTRAINT schema_migration_sha512_check
        CHECK (sha512 IS NOT NULL AND sha512 ~ '^[a-f0-9]{128}$') NOT VALID;
