ALTER TABLE stash.instance_config
    ADD COLUMN date_format text NOT NULL DEFAULT 'DD/MM/YYYY',
    ADD COLUMN time_format text NOT NULL DEFAULT 'h:mm a',
    ADD CONSTRAINT instance_config_date_format_check
        CHECK (date_format IN ('DD/MM/YYYY', 'MM/DD/YYYY')),
    ADD CONSTRAINT instance_config_time_format_check
        CHECK (time_format IN ('HH:mm', 'h:mm a'));
