-- Store one automatic bill assignment per owned transaction for Budget and Transactions.
ALTER TABLE stash.budget_matching_rule
    ADD CONSTRAINT budget_matching_rule_owner_id_key UNIQUE ("user", id);

CREATE TABLE stash.bill_payment_match (
    "user" text NOT NULL,
    transaction_id text NOT NULL REFERENCES stash.redbark_transaction(id) ON DELETE CASCADE,
    rule_id text NOT NULL,
    paid_on date NOT NULL,
    amount numeric NOT NULL CHECK (amount > 0 AND amount < 'Infinity'::numeric),
    PRIMARY KEY ("user", transaction_id),
    FOREIGN KEY ("user", rule_id) REFERENCES stash.budget_matching_rule("user", id) ON DELETE CASCADE
);
CREATE INDEX bill_payment_match_window_idx ON stash.bill_payment_match("user", paid_on);
CREATE INDEX bill_payment_match_rule_idx ON stash.bill_payment_match(rule_id);
CREATE INDEX bill_payment_match_transaction_idx ON stash.bill_payment_match(transaction_id);

ALTER TABLE stash.bill_payment_match ENABLE ROW LEVEL SECURITY;
CREATE POLICY stash_server_access ON stash.bill_payment_match TO stash_app USING (true) WITH CHECK (true);
REVOKE ALL ON stash.bill_payment_match FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE, DELETE ON stash.bill_payment_match TO stash_app;

ALTER TABLE stash.job_run
    DROP CONSTRAINT job_run_trigger_check,
    ADD CONSTRAINT job_run_trigger_check CHECK (trigger IN ('scheduled', 'manual', 'rule_change'));

-- Make the first run due immediately so upgrades backfill existing bill rules.
INSERT INTO stash.job_schedule(id, schedule, timezone, next_run_at)
VALUES ('transaction-matching', '*/5 * * * *', 'UTC', clock_timestamp())
ON CONFLICT (id) DO NOTHING;

CREATE FUNCTION stash.queue_bill_matching_after_rule_change() RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $$
DECLARE owner_id text;
BEGIN
    IF TG_OP = 'UPDATE' AND (to_jsonb(NEW) - 'updated_at') = (to_jsonb(OLD) - 'updated_at') THEN
        RETURN NULL;
    END IF;
    owner_id := CASE WHEN TG_OP = 'DELETE' THEN OLD."user" ELSE NEW."user" END;

    -- Classification only affects this job for owners with bill rules.
    IF TG_TABLE_NAME = 'transaction_rule' AND NOT EXISTS (
        SELECT 1 FROM stash.budget_matching_rule WHERE "user" = owner_id AND enabled
    ) THEN
        RETURN NULL;
    END IF;

    -- Coalesce edits into one waiting run, including when an earlier run is still processing.
    INSERT INTO stash.job_run(job_id, concurrency_group, trigger)
    VALUES ('transaction-matching', 'transaction-matching', 'rule_change')
    ON CONFLICT DO NOTHING;
    RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION stash.queue_bill_matching_after_rule_change() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION stash.queue_bill_matching_after_rule_change() TO stash_app;

CREATE TRIGGER bill_matching_rule_queue_job
AFTER INSERT OR UPDATE OR DELETE ON stash.budget_matching_rule
FOR EACH ROW EXECUTE FUNCTION stash.queue_bill_matching_after_rule_change();

CREATE TRIGGER transaction_rule_queue_bill_matching_job
AFTER INSERT OR UPDATE OR DELETE ON stash.transaction_rule
FOR EACH ROW EXECUTE FUNCTION stash.queue_bill_matching_after_rule_change();
