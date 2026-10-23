ALTER TABLE stash.instance_config
    ADD COLUMN is_stash_api_enabled boolean NOT NULL DEFAULT false,
    ADD COLUMN is_redbark_api_enabled boolean NOT NULL DEFAULT true,
    ADD COLUMN is_coinmarketcap_api_enabled boolean NOT NULL DEFAULT false,
    ADD COLUMN is_brandfetch_api_enabled boolean NOT NULL DEFAULT false,
    ADD COLUMN is_goldapi_api_enabled boolean NOT NULL DEFAULT false,
    ADD COLUMN is_openai_api_enabled boolean NOT NULL DEFAULT false,
    ADD COLUMN is_stripe_api_enabled boolean NOT NULL DEFAULT false,
    ADD CONSTRAINT instance_config_redbark_enabled_check CHECK (is_redbark_api_enabled);

-- Preserve configured integrations without reading or rewriting their encrypted credentials.
WITH enabled AS (
    SELECT singleton,
        coalesce(btrim(stash_api_key), '') <> '' AS stash,
        coalesce(btrim(coinmarketcap_api_key), '') <> '' AS coinmarketcap,
        (coalesce(btrim(brandfetch_api_key), '') <> ''
            OR coalesce(btrim(brandfetch_client_id), '') <> '') AS brandfetch,
        coalesce(btrim(goldapi_api_key), '') <> '' AS goldapi,
        coalesce(btrim(openai_api_key), '') <> '' AS openai,
        EXISTS (
            SELECT 1 FROM stash.user_preferences
            WHERE is_stripe_integration_enabled
              AND coalesce(btrim(stripe_api_key), '') <> ''
        ) AS stripe
    FROM stash.instance_config
)
UPDATE stash.instance_config AS config
SET is_stash_api_enabled = enabled.stash,
    is_coinmarketcap_api_enabled = enabled.coinmarketcap,
    is_brandfetch_api_enabled = enabled.brandfetch,
    is_goldapi_api_enabled = enabled.goldapi,
    is_openai_api_enabled = enabled.openai,
    is_stripe_api_enabled = enabled.stripe,
    version = config.version + 1,
    updated_at = now()
FROM enabled
WHERE config.singleton = enabled.singleton
  AND (enabled.stash OR enabled.coinmarketcap OR enabled.brandfetch
       OR enabled.goldapi OR enabled.openai OR enabled.stripe);
