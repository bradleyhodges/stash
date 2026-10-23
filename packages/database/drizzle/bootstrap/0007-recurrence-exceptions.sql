ALTER TABLE stash.budget
    ADD COLUMN additional_dates date[] NOT NULL DEFAULT ARRAY[]::date[],
    ADD COLUMN excluded_dates date[] NOT NULL DEFAULT ARRAY[]::date[],
    ADD CONSTRAINT budget_recurrence_exceptions_check CHECK (
        cardinality(additional_dates) <= 100 AND cardinality(excluded_dates) <= 100
        AND array_position(additional_dates, NULL) IS NULL AND array_position(excluded_dates, NULL) IS NULL
    );

CREATE OR REPLACE VIEW stash.budget_dto WITH (security_invoker = true) AS
SELECT "user", id, jsonb_build_object('id', id, 'name', name, 'direction', direction, 'amount', amount, 'currency', currency, 'frequency', frequency, 'nextDue', next_due, 'additionalDates', additional_dates, 'excludedDates', excluded_dates) AS data FROM stash.budget WHERE deleted_at IS NULL;
