-- The hosted valuation service is shared by every linked property on an instance.
CREATE TABLE stash.property_valuation_cooldown (
    singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
    retry_at timestamptz NOT NULL
);

-- Honour a limit already recorded by an earlier Stash version during rollout.
INSERT INTO stash.property_valuation_cooldown (retry_at)
SELECT max(valuation_next_check_at)
FROM stash.property
WHERE valuation_last_error_code IN ('rate_limited', 'provider_rate_limited')
    AND valuation_next_check_at > now()
HAVING count(*) > 0;

ALTER TABLE stash.property_valuation_cooldown ENABLE ROW LEVEL SECURITY;
CREATE POLICY stash_server_access ON stash.property_valuation_cooldown
    TO stash_app USING (true) WITH CHECK (true);
REVOKE ALL ON stash.property_valuation_cooldown FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON stash.property_valuation_cooldown TO stash_app;
