ALTER TABLE stash.instance_config
    ADD COLUMN merchant_contributions_enabled boolean NOT NULL DEFAULT true;
