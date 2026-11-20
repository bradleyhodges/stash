-- Keep legacy is_manage_value inert. Existing properties remain unknown and opted out.
ALTER TABLE stash.property
    ADD COLUMN country_code text CHECK (country_code IS NULL OR country_code ~ '^[A-Z]{2}$'),
    ADD COLUMN automatic_valuation boolean NOT NULL DEFAULT false,
    ADD COLUMN valuation_revision integer NOT NULL DEFAULT 0,
    ADD COLUMN valuation_lease_token uuid,
    ADD COLUMN valuation_lease_expires_at timestamptz,
    ADD COLUMN valuation_last_checked_at timestamptz,
    ADD COLUMN valuation_next_check_at timestamptz,
    ADD COLUMN valuation_last_error_code text,
    ADD COLUMN valuation_estimate jsonb,
    ADD COLUMN valuation_manual_date date,
    ADD CONSTRAINT property_automatic_valuation_link_check CHECK (
        NOT automatic_valuation OR (country_code = 'AU' AND nullif(btrim(au_realestate_property_id),'') IS NOT NULL AND country_code IS NOT NULL)
    );

UPDATE stash.property SET valuation_manual_date=valuation_date;

CREATE INDEX property_valuation_due_idx ON stash.property (valuation_next_check_at, id)
    WHERE automatic_valuation AND country_code='AU' AND deleted_at IS NULL;

-- Immutable applied observations retain the source quote and exact conversion evidence.
CREATE TABLE stash.property_valuation_observation (
    id text PRIMARY KEY DEFAULT stash.generate_ulid(NULL::text),
    property_id text NOT NULL REFERENCES stash.property(id) ON DELETE CASCADE,
    address_id text NOT NULL,
    source_date date NOT NULL,
    quote jsonb NOT NULL,
    checked_at timestamptz NOT NULL,
    currency text NOT NULL,
    value numeric(18,2) NOT NULL CHECK (value > 0 AND value <= 1000000000000),
    aud_rate numeric,
    target_rate numeric,
    fx_date date,
    asset_valuation_id text NOT NULL REFERENCES stash.asset_valuation(id),
    UNIQUE(property_id,address_id,source_date)
);
ALTER TABLE stash.property_valuation_observation ENABLE ROW LEVEL SECURITY;
CREATE POLICY stash_server_access ON stash.property_valuation_observation TO stash_app USING (true) WITH CHECK (true);
REVOKE ALL ON stash.property_valuation_observation FROM PUBLIC;
GRANT SELECT,INSERT,UPDATE,DELETE ON stash.property_valuation_observation TO stash_app;
