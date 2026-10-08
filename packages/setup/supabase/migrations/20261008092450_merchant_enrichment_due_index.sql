-- Avoid scanning the entire shared cache when locating expired image jobs.
CREATE INDEX merchant_enrichment_idle_due ON public.merchant_enrichment_job(available_at,merchant_id) WHERE state='idle';
