CREATE TABLE stash.job_schedule (
    id text PRIMARY KEY CHECK (id ~ '^[a-z][a-z0-9-]{0,63}$'),
    enabled boolean NOT NULL DEFAULT true,
    schedule text NOT NULL CHECK (length(schedule) BETWEEN 9 AND 100),
    timezone text NOT NULL CHECK (length(timezone) BETWEEN 1 AND 64),
    version integer NOT NULL DEFAULT 1 CHECK (version > 0),
    next_run_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    updated_by text REFERENCES stash."user"(id) ON DELETE SET NULL
);
CREATE INDEX job_schedule_due_idx ON stash.job_schedule(next_run_at) WHERE enabled;

CREATE TABLE stash.job_run (
    id text PRIMARY KEY DEFAULT stash.generate_ulid(),
    job_id text NOT NULL REFERENCES stash.job_schedule(id),
    concurrency_group text NOT NULL,
    trigger text NOT NULL CHECK (trigger IN ('scheduled','manual')),
    scheduled_for timestamptz,
    requested_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    requested_by text REFERENCES stash."user"(id) ON DELETE SET NULL,
    started_at timestamptz,
    finished_at timestamptz,
    status text NOT NULL DEFAULT 'queued' CHECK (status IN (
        'queued','running','completed','deferred','skipped','busy','partial','failed',
        'cancelled','timed_out','interrupted'
    )),
    counts jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(counts)='object' AND octet_length(counts::text)<=2048),
    error_code text CHECK (error_code IN ('provider_unavailable','work_failed','lease_lost','runtime_stopped','deadline_exceeded')),
    cancel_requested_at timestamptz,
    lease_token uuid,
    lease_expires_at timestamptz,
    CHECK ((trigger='scheduled') = (scheduled_for IS NOT NULL)),
    CHECK ((status IN ('queued','running')) = (finished_at IS NULL))
);
CREATE UNIQUE INDEX job_run_occurrence_idx ON stash.job_run(job_id,scheduled_for) WHERE trigger='scheduled';
CREATE UNIQUE INDEX job_run_pending_idx ON stash.job_run(job_id,trigger) WHERE status='queued';
CREATE INDEX job_run_queue_idx ON stash.job_run(requested_at,id) WHERE status='queued';
CREATE INDEX job_run_history_idx ON stash.job_run(id DESC);
CREATE INDEX job_run_finished_idx ON stash.job_run(finished_at) WHERE finished_at IS NOT NULL;

CREATE TABLE stash.job_lease (
    concurrency_group text PRIMARY KEY,
    run_id text NOT NULL UNIQUE REFERENCES stash.job_run(id) ON DELETE CASCADE,
    owner uuid NOT NULL,
    token uuid NOT NULL,
    expires_at timestamptz NOT NULL
);
CREATE INDEX job_lease_expiry_idx ON stash.job_lease(expires_at);

-- Idempotency lasts as long as the retained run (90 days). Cancel requests share
-- the namespace with manual runs so the same key cannot mean two commands.
CREATE TABLE stash.job_request (
    actor text NOT NULL REFERENCES stash."user"(id) ON DELETE CASCADE,
    request_id uuid NOT NULL,
    action text NOT NULL CHECK (action IN ('run','cancel')),
    target text NOT NULL,
    run_id text NOT NULL REFERENCES stash.job_run(id) ON DELETE CASCADE,
    PRIMARY KEY(actor,request_id)
);

ALTER TABLE stash.job_schedule ENABLE ROW LEVEL SECURITY;
ALTER TABLE stash.job_run ENABLE ROW LEVEL SECURITY;
ALTER TABLE stash.job_lease ENABLE ROW LEVEL SECURITY;
ALTER TABLE stash.job_request ENABLE ROW LEVEL SECURITY;
CREATE POLICY stash_server_access ON stash.job_schedule TO stash_app USING (true) WITH CHECK (true);
CREATE POLICY stash_server_access ON stash.job_run TO stash_app USING (true) WITH CHECK (true);
CREATE POLICY stash_server_access ON stash.job_lease TO stash_app USING (true) WITH CHECK (true);
CREATE POLICY stash_server_access ON stash.job_request TO stash_app USING (true) WITH CHECK (true);
REVOKE ALL ON stash.job_schedule,stash.job_run,stash.job_lease,stash.job_request FROM PUBLIC;
GRANT SELECT,INSERT,UPDATE,DELETE ON stash.job_schedule,stash.job_run,stash.job_lease,stash.job_request TO stash_app;
