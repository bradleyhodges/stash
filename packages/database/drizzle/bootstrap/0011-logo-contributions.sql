ALTER TABLE stash.instance_config
    ADD COLUMN is_logo_contribution_enabled boolean NOT NULL DEFAULT true;
