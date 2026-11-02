-- This owner-only marker commits with restored rows. Startup compares it with the
-- private filesystem journal before deciding whether to finish or roll back files.
CREATE TABLE stash.recovery_commit (
    singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
    operation uuid NOT NULL UNIQUE,
    committed_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE stash.recovery_commit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON stash.recovery_commit FROM PUBLIC, stash_app;
