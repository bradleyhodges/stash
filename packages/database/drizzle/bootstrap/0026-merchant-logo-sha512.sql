-- Reuse intact cached artwork and derive the digest from the bytes on future writes.
ALTER TABLE stash.merchant_logo
    ALTER COLUMN sha256 DROP NOT NULL,
    ADD COLUMN sha512 text GENERATED ALWAYS AS (
        CASE WHEN sha256 IS NULL OR sha256 = encode(sha256(content), 'hex')
            THEN encode(sha512(content), 'hex')
        END
    ) STORED;

-- Make damaged legacy entries eligible for the usual refresh or catalogue rebuild.
UPDATE stash.merchant_logo
SET expires_at = LEAST(expires_at, now())
WHERE sha512 IS NULL;

UPDATE stash.merchant_enrichment_job AS job
SET available_at = LEAST(job.available_at, now())
FROM stash.merchant_logo AS logo
WHERE logo.merchant_id = job.merchant_id AND logo.sha512 IS NULL AND job.state = 'idle';

UPDATE stash.merchant AS merchant
SET identity = merchant.identity - 'catalogue_version'
FROM stash.merchant_logo AS logo
WHERE logo.merchant_id = merchant.id AND logo.sha512 IS NULL
    AND merchant.identity->>'icon_source' = 'catalogue';
