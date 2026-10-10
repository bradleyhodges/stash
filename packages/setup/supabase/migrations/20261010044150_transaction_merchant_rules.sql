-- Rule evaluation belongs to individual transactions, including negative results.
ALTER TABLE public.redbark_transaction
    ADD COLUMN merchant_rule_id text CHECK (merchant_rule_id ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND length(merchant_rule_id) <= 100),
    ADD COLUMN merchant_rule_version text CHECK (merchant_rule_version ~ '^[a-f0-9]{64}$'),
    ADD CONSTRAINT merchant_rule_provenance CHECK (merchant_rule_id IS NULL OR merchant_rule_version IS NOT NULL);

CREATE INDEX redbark_transaction_rule_version_idx
    ON public.redbark_transaction(merchant_rule_version NULLS FIRST, user_redbark_id, account_id, id)
    WHERE deleted_at IS NULL;

CREATE FUNCTION public.merchant_invalidate_rule() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
    -- The existing merchant_link trigger relinks every projected payload. Its rule
    -- provenance must be cleared too, even when a provider replays identical data.
    NEW.merchant_rule_id := NULL;
    NEW.merchant_rule_version := NULL;
    RETURN NEW;
END
$$;
REVOKE ALL ON FUNCTION public.merchant_invalidate_rule() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.merchant_invalidate_rule() TO service_role;
CREATE TRIGGER merchant_rule_invalidate
    BEFORE INSERT OR UPDATE OF payload, deleted_at ON public.redbark_transaction
    FOR EACH ROW EXECUTE FUNCTION public.merchant_invalidate_rule();

COMMENT ON COLUMN public.redbark_transaction.merchant_rule_version IS 'Content hash of the last evaluated transaction merchant catalogue, including unmatched or ambiguous results.';
COMMENT ON COLUMN public.redbark_transaction.merchant_rule_id IS 'Matched catalogue filename stem. Null means no unambiguous match; provider enrichment may apply.';
