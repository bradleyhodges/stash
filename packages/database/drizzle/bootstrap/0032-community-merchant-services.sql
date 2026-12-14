CREATE TABLE stash.merchant_contribution_outbox (
    id uuid PRIMARY KEY,
    owner_id text NOT NULL REFERENCES stash."user" (id) ON DELETE CASCADE,
    local_merchant_id text NOT NULL REFERENCES stash.merchant (id) ON DELETE CASCADE,
    state text NOT NULL DEFAULT 'queued'
        CHECK (state IN ('queued', 'sending', 'sent', 'failed', 'cancelled', 'withdrawn')),
    operation text NOT NULL DEFAULT 'submit' CHECK (operation IN ('submit', 'withdraw')),
    report_ciphertext text,
    file_ciphertext text[],
    file_type text,
    receipt_ciphertext text,
    attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
    available_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz NOT NULL DEFAULT (now() + interval '7 days'),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    lease_id uuid,
    error_code text,
    CONSTRAINT merchant_contribution_lease_check CHECK ((state = 'sending') = (lease_id IS NOT NULL))
);

CREATE INDEX merchant_contribution_due_idx
    ON stash.merchant_contribution_outbox (available_at, id)
    WHERE state IN ('queued', 'sending');

CREATE INDEX merchant_contribution_owner_idx
    ON stash.merchant_contribution_outbox (owner_id, local_merchant_id, created_at DESC);

CREATE TABLE stash.merchant_catalogue_snapshot (
    channel text PRIMARY KEY CHECK (channel IN ('pro', 'public')),
    sequence bigint NOT NULL CHECK (sequence > 0),
    matching_version text NOT NULL,
    metadata_version text NOT NULL,
    manifest_sha256 text NOT NULL CHECK (manifest_sha256 ~ '^[0-9a-f]{64}$'),
    etag text,
    access_until timestamptz,
    merchants jsonb NOT NULL CHECK (jsonb_typeof(merchants) = 'array'),
    rules jsonb NOT NULL CHECK (jsonb_typeof(rules) = 'array'),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE stash.merchant_catalogue_artifact (
    sha256 text PRIMARY KEY CHECK (sha256 ~ '^[0-9a-f]{64}$'),
    content bytea NOT NULL CHECK (octet_length(content) BETWEEN 1 AND 4194304),
    last_used_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE stash.merchant_catalogue_generation (
    matching_version text PRIMARY KEY CHECK (matching_version ~ '^[0-9a-f]{64}$'),
    channel text NOT NULL CHECK (channel IN ('pro', 'public'))
);

CREATE TABLE stash.merchant_catalogue_artifact_reference (
    channel text NOT NULL REFERENCES stash.merchant_catalogue_snapshot (channel) ON DELETE CASCADE,
    sha256 text NOT NULL REFERENCES stash.merchant_catalogue_artifact (sha256),
    PRIMARY KEY (channel, sha256)
);

CREATE TABLE stash.merchant_catalogue_logo (
    sha256 text PRIMARY KEY CHECK (sha256 ~ '^[0-9a-f]{64}$'),
    sha512 text NOT NULL CHECK (sha512 ~ '^[0-9a-f]{128}$'),
    content bytea NOT NULL CHECK (octet_length(content) BETWEEN 12 AND 131072)
);

CREATE TABLE stash.merchant_catalogue_logo_reference (
    channel text NOT NULL REFERENCES stash.merchant_catalogue_snapshot (channel) ON DELETE CASCADE,
    sha256 text NOT NULL REFERENCES stash.merchant_catalogue_logo (sha256),
    PRIMARY KEY (channel, sha256)
);

DO $policy$
DECLARE
    relation text;
BEGIN
    FOREACH relation IN ARRAY ARRAY[
        'merchant_contribution_outbox', 'merchant_catalogue_snapshot',
        'merchant_catalogue_artifact', 'merchant_catalogue_generation',
        'merchant_catalogue_artifact_reference', 'merchant_catalogue_logo',
        'merchant_catalogue_logo_reference'
    ]
    LOOP
        EXECUTE format('ALTER TABLE stash.%I ENABLE ROW LEVEL SECURITY', relation);
        EXECUTE format('REVOKE ALL ON stash.%I FROM PUBLIC', relation);
        EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON stash.%I TO stash_app', relation);
        EXECUTE format(
            'CREATE POLICY stash_server_access ON stash.%I TO stash_app USING (true) WITH CHECK (true)',
            relation
        );
    END LOOP;
END
$policy$;
