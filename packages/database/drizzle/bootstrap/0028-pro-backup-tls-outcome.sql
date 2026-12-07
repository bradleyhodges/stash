-- Preserve existing backup history while allowing a fixed Pro TLS failure code.
ALTER TABLE stash.job_run
    DROP CONSTRAINT job_run_error_code_check,
    ADD CONSTRAINT job_run_error_code_check CHECK (error_code IN (
        'provider_unavailable', 'work_failed', 'lease_lost', 'runtime_stopped',
        'deadline_exceeded', 'remote_archive_too_large', 'remote_encryption_required',
        'pro_tls_failed'
    ));
