ALTER TABLE stash.instance_config
    ADD COLUMN country text NOT NULL DEFAULT '',
    ADD COLUMN region text NOT NULL DEFAULT '',
    ADD CONSTRAINT instance_config_country_check CHECK (country = '' OR country ~ '^[A-Z]{2}$'),
    ADD CONSTRAINT instance_config_region_check CHECK (length(region) <= 100 AND (country <> '' OR region = ''));
