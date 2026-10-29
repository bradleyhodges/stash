-- Shared provider observations contain no account data or credentials. Existing
-- holdings remain manual until their owner explicitly selects Pro pricing.
CREATE TABLE stash.market_fx (
    currency text NOT NULL CHECK(currency IN ('AUD','NZD','CAD','GBP','EUR','DKK','NOK','PLN','SEK','BRL')),
    date date NOT NULL,
    rate numeric NOT NULL CHECK(rate>0 AND rate<'Infinity'::numeric AND length(rate::text)<=100),
    observed_at timestamptz NOT NULL,
    fetched_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY(currency,date)
);
CREATE TABLE stash.market_quote (
    kind text NOT NULL,
    symbol text NOT NULL,
    price numeric NOT NULL CHECK(price>0 AND price<'Infinity'::numeric AND length(price::text)<=100),
    observed_at timestamptz NOT NULL,
    fetched_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY(kind,symbol),
    CHECK((kind='crypto' AND symbol IN ('BTC','ETH')) OR (kind='metal' AND symbol IN ('XAU','XAG','XPT','XPD')))
);
ALTER TABLE stash.market_fx ENABLE ROW LEVEL SECURITY;
ALTER TABLE stash.market_quote ENABLE ROW LEVEL SECURITY;
CREATE POLICY stash_server_access ON stash.market_fx TO stash_app USING(true) WITH CHECK(true);
CREATE POLICY stash_server_access ON stash.market_quote TO stash_app USING(true) WITH CHECK(true);
REVOKE ALL ON stash.market_fx,stash.market_quote FROM PUBLIC;
GRANT SELECT,INSERT,UPDATE,DELETE ON stash.market_fx,stash.market_quote TO stash_app;

ALTER TABLE stash.holding
    ADD COLUMN price_source text NOT NULL DEFAULT 'manual' CHECK(price_source IN ('manual','stash_pro')),
    ADD COLUMN price_observed_at timestamptz,
    ADD COLUMN price_fx_date date,
    ADD CONSTRAINT holding_pro_symbol CHECK(price_source='manual' OR (type='crypto' AND symbol IN ('BTC','ETH')));

ALTER TABLE stash.precious_metal_request ADD COLUMN provider text NOT NULL DEFAULT 'goldapi' CHECK(provider IN ('goldapi','stash_pro'));
ALTER TABLE stash.precious_metal_request DROP CONSTRAINT precious_metal_request_price_date_metal_key;
ALTER TABLE stash.precious_metal_request ADD CONSTRAINT precious_metal_request_provider_date_metal_key UNIQUE(provider,price_date,metal,currency);
CREATE UNIQUE INDEX precious_metal_request_goldapi_daily ON stash.precious_metal_request(price_date,metal) WHERE provider='goldapi';
ALTER TABLE stash.precious_metal_price DROP CONSTRAINT precious_metal_price_provider_check;
ALTER TABLE stash.precious_metal_price ADD CONSTRAINT precious_metal_price_provider_check CHECK(provider IN ('goldapi','stash_pro'));
ALTER TABLE stash.precious_metal_price DROP CONSTRAINT precious_metal_price_metal_currency_price_date_key;
ALTER TABLE stash.precious_metal_price ADD CONSTRAINT precious_metal_price_provider_metal_currency_date_key UNIQUE(provider,metal,currency,price_date);
-- Retain the exact source price and FX product, avoiding the old 8-place coercion.
ALTER TABLE stash.precious_metal_price ALTER COLUMN price_per_gram TYPE numeric;
ALTER TABLE stash.precious_metal_price ALTER COLUMN price_per_troy_ounce TYPE numeric;
