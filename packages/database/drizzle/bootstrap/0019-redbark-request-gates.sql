-- Preserve provider cooldowns and pending discovery across scheduled runs and restarts.
CREATE TABLE stash.redbark_request_gate (
    credential_id text NOT NULL,
    operation text NOT NULL,
    scope_id text NOT NULL DEFAULT '',
    retry_at timestamptz NOT NULL DEFAULT now(),
    snapshot_pending boolean NOT NULL DEFAULT false,
    error_code text,
    request_id text,
    PRIMARY KEY (credential_id, operation, scope_id),
    CONSTRAINT redbark_request_gate_snapshot_check CHECK (
        NOT snapshot_pending OR (operation = 'get_me' AND scope_id = '')
    )
);
ALTER TABLE stash.redbark_request_gate ENABLE ROW LEVEL SECURITY;
CREATE POLICY stash_server_access ON stash.redbark_request_gate TO stash_app USING (true) WITH CHECK (true);
REVOKE ALL ON stash.redbark_request_gate FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE, DELETE ON stash.redbark_request_gate TO stash_app;
