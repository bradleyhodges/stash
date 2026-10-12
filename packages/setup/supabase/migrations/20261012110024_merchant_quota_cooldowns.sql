-- Keep shared quota checks bounded while preserving independent logo/fallback work.
CREATE INDEX merchant_enrichment_quota_cooldown
ON public.merchant_enrichment_job (stage, available_at DESC)
WHERE last_error = 'provider_insufficient_quota';
