-- Retain upstream nulls and exact text (MCCs are codes, not numbers).
-- Generated columns backfill existing rows and follow every future payload upsert.
ALTER TABLE public.redbark_transaction
    ADD COLUMN merchant_name text GENERATED ALWAYS AS (payload->>'merchant_name') STORED,
    ADD COLUMN merchant_category_code text GENERATED ALWAYS AS (payload->>'merchant_category_code') STORED,
    ADD COLUMN reference text GENERATED ALWAYS AS (payload->>'reference') STORED,
    ADD COLUMN extended_description text GENERATED ALWAYS AS (payload->>'extended_description') STORED;

CREATE OR REPLACE VIEW public.redbark_transactions WITH(security_invoker=true) AS
SELECT u.account_id AS source_account_id,t.account_id,t.id,t.date,t.status,t.payload,t.observed_at,t.changed_at,t.user_redbark_id,
    t.merchant_name,t.merchant_category_code,t.reference,t.extended_description
FROM public.redbark_transaction t JOIN public.user_redbark u ON u.id=t.user_redbark_id WHERE t.deleted_at IS NULL;

COMMENT ON COLUMN public.redbark_transaction.merchant_name IS 'Merchant name supplied by Redbark; null when unavailable. No inference from transaction description.';
COMMENT ON COLUMN public.redbark_transaction.merchant_category_code IS 'Provider merchant category code, preserved as text including leading zeros.';
COMMENT ON COLUMN public.redbark_transaction.payload IS 'Complete sanitized upstream transaction, including all merchant fields and any future provider-specific enrichment.';
