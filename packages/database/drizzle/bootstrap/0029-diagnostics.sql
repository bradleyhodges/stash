ALTER TABLE stash.instance_config
    ADD COLUMN is_automatic_issue_reporting_enabled boolean NOT NULL DEFAULT true,
    ADD COLUMN is_anonymous_telemetry_enabled boolean NOT NULL DEFAULT true;
