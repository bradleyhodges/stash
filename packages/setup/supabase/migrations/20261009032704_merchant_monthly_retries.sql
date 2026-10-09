-- One automatic retry in the following UTC calendar month, distributed across the month.
CREATE FUNCTION public.merchant_next_retry_at(base_time timestamptz) RETURNS timestamptz LANGUAGE sql VOLATILE SET search_path='' AS $$
 SELECT ((date_trunc('month',base_time AT TIME ZONE 'UTC')+interval '1 month') + random()*((date_trunc('month',base_time AT TIME ZONE 'UTC')+interval '2 months')-(date_trunc('month',base_time AT TIME ZONE 'UTC')+interval '1 month'))) AT TIME ZONE 'UTC'
$$;
REVOKE ALL ON FUNCTION public.merchant_next_retry_at(timestamptz) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.merchant_next_retry_at(timestamptz) TO service_role;
ALTER TABLE public.merchant_enrichment_job ADD COLUMN last_attempted_at timestamptz, ADD COLUMN last_completed_at timestamptz;
CREATE OR REPLACE FUNCTION public.merchant_enrichment(p_action text,p_owner uuid,p_data jsonb DEFAULT '{}') RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE j public.merchant_enrichment_job; m public.merchant; mid uuid; p text; bucket date; count_used integer; cap integer;
BEGIN
 IF p_owner IS NULL THEN RAISE EXCEPTION 'owner_required'; END IF;
 IF p_action='prepare_backfill' THEN
   UPDATE public.merchant_enrichment_job q SET state='pending',stage=CASE WHEN m.identity IS NULL THEN 'identify' ELSE 'logo' END,available_at=now(),attempts=0,research_attempt=0,last_error=NULL
   FROM public.merchant m WHERE m.id=q.merchant_id AND q.state<>'processing' AND (m.identity IS NULL OR NOT EXISTS(SELECT 1 FROM public.merchant_logo l WHERE l.merchant_id=m.id AND l.expires_at>now()));
   RETURN 'true'::jsonb;
 END IF;
 IF p_action='claim' THEN
   UPDATE public.merchant_enrichment_job q SET state='pending',stage='identify',research_attempt=0,attempts=0,owner=NULL,lease_until=NULL,updated_at=now()
   FROM public.merchant m WHERE m.id=q.merchant_id AND m.identity IS NULL AND q.state='idle' AND q.available_at<=now();
   DELETE FROM public.merchant_logo WHERE expires_at<=now();
   -- Asset licensing has its own lifetime, independent of one-year identity freshness.
   UPDATE public.merchant_enrichment_job q SET stage='logo',state='pending',attempts=0,available_at=now()
   FROM public.merchant x WHERE x.id=q.merchant_id AND x.identity IS NOT NULL AND q.state='idle' AND q.available_at<=now()
   AND NOT EXISTS(SELECT 1 FROM public.merchant_logo l WHERE l.merchant_id=x.id AND l.expires_at>now());
   SELECT q.* INTO j FROM public.merchant_enrichment_job q JOIN public.merchant x ON x.id=q.merchant_id
   WHERE (q.state='pending' OR (q.state='processing' AND q.lease_until<now())) AND q.available_at<=now()
   AND (NOT coalesce((p_data->>'skip_logos')::boolean,false) OR q.stage<>'logo')
   AND (NOT coalesce((p_data->>'only_named')::boolean,false) OR x.merchant_name IS NOT NULL)
   ORDER BY CASE q.stage WHEN 'logo' THEN 0 WHEN 'fallback' THEN 1 ELSE 2 END,(x.merchant_name IS NULL),q.available_at,q.merchant_id FOR UPDATE OF q SKIP LOCKED LIMIT 1;
   IF NOT FOUND THEN RETURN 'null'::jsonb; END IF;
   UPDATE public.merchant_enrichment_job SET state='processing',owner=p_owner,lease_until=now()+interval '4 minutes',last_attempted_at=now(),updated_at=now() WHERE merchant_id=j.merchant_id;
   SELECT * INTO m FROM public.merchant WHERE id=j.merchant_id;
   RETURN jsonb_build_object('id',m.id,'name',m.merchant_name,'descriptor',m.descriptor,'country',m.country_code,'identity',m.identity,'stage',j.stage,'attempts',j.attempts,'researchAttempt',j.research_attempt);
 END IF;
 mid := (p_data->>'id')::uuid;
 -- Match ingestion's merchant -> job lock order to avoid deadlocks.
 PERFORM 1 FROM public.merchant WHERE id=mid FOR UPDATE;
 SELECT * INTO j FROM public.merchant_enrichment_job WHERE merchant_id=mid FOR UPDATE;
 IF NOT FOUND OR j.state<>'processing' OR j.owner IS DISTINCT FROM p_owner OR j.lease_until<=now() THEN RAISE EXCEPTION 'lease_lost'; END IF;
 IF p_action='reserve' THEN
   p := p_data->>'provider';
   IF p='openai' AND j.stage='identify' THEN bucket:=(now() AT TIME ZONE 'UTC')::date; cap:=greatest(1,least(5000,coalesce((p_data->>'daily_cap')::integer,500)));
   ELSIF p='brandfetch_transaction' AND j.stage='fallback' THEN
     IF NOT EXISTS(SELECT 1 FROM public.merchant WHERE id=mid AND country_code IS NOT NULL AND identity IS NULL) THEN RETURN 'false'::jsonb; END IF;
     bucket:=date_trunc('month',now() AT TIME ZONE 'UTC')::date; cap:=100;
     INSERT INTO public.merchant_provider_usage(provider,period,used) VALUES('brandfetch_transaction_day',(now() AT TIME ZONE 'UTC')::date,0) ON CONFLICT DO NOTHING;
     SELECT used INTO count_used FROM public.merchant_provider_usage WHERE provider='brandfetch_transaction_day' AND period=(now() AT TIME ZONE 'UTC')::date FOR UPDATE;
     -- Daily usage is telemetry; the enforceable allowance is 100 per month.
   ELSE RAISE EXCEPTION 'invalid_reservation'; END IF;
   INSERT INTO public.merchant_provider_usage(provider,period,used) VALUES(p,bucket,1)
   ON CONFLICT(provider,period) DO UPDATE SET used=public.merchant_provider_usage.used+1 WHERE public.merchant_provider_usage.used<cap
   RETURNING used INTO count_used;
   IF count_used IS NOT NULL AND p='brandfetch_transaction' THEN
     UPDATE public.merchant_provider_usage SET used=used+1 WHERE provider='brandfetch_transaction_day' AND period=(now() AT TIME ZONE 'UTC')::date;
   END IF;
   RETURN to_jsonb(count_used IS NOT NULL);
 ELSIF p_action='identified' THEN
   IF j.stage NOT IN ('identify','fallback') OR jsonb_typeof(p_data->'identity') IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'invalid_identity'; END IF;
   DELETE FROM public.merchant_logo l USING public.merchant x WHERE l.merchant_id=mid AND x.id=mid AND x.identity->>'domain' IS DISTINCT FROM p_data->'identity'->>'domain';
   UPDATE public.merchant SET identity=p_data->'identity',identified_at=now(),refresh_after=now()+interval '1 year' WHERE id=mid;
   UPDATE public.merchant_enrichment_job SET stage='logo',state='pending',attempts=0,owner=NULL,lease_until=NULL,available_at=now(),last_error=NULL,updated_at=now() WHERE merchant_id=mid;
 ELSIF p_action='research' THEN
   IF j.stage<>'identify' OR j.research_attempt<>0 THEN RAISE EXCEPTION 'invalid_research_pass'; END IF;
   UPDATE public.merchant_enrichment_job SET research_attempt=1,state='pending',owner=NULL,lease_until=NULL,available_at=now(),updated_at=now() WHERE merchant_id=mid;
 ELSIF p_action='fallback' THEN
   IF j.stage<>'identify' THEN RAISE EXCEPTION 'invalid_stage'; END IF;
   UPDATE public.merchant_enrichment_job SET stage='fallback',state='pending',attempts=0,owner=NULL,lease_until=NULL,available_at=now(),updated_at=now() WHERE merchant_id=mid;
 ELSIF p_action='logo' THEN
   IF j.stage<>'logo' THEN RAISE EXCEPTION 'invalid_stage'; END IF;
   INSERT INTO public.merchant_logo(merchant_id,content,content_type,sha256,domain,expires_at)
   VALUES(mid,decode(p_data->>'base64','base64'),p_data->>'content_type',p_data->>'sha256',p_data->>'domain',now()+interval '30 days')
   ON CONFLICT(merchant_id) DO UPDATE SET content=EXCLUDED.content,content_type=EXCLUDED.content_type,sha256=EXCLUDED.sha256,domain=EXCLUDED.domain,fetched_at=now(),expires_at=EXCLUDED.expires_at;
   UPDATE public.merchant_enrichment_job SET state='idle',last_completed_at=now(),available_at=now()+interval '29 days',owner=NULL,lease_until=NULL,last_error=NULL,updated_at=now() WHERE merchant_id=mid;
 ELSIF p_action IN ('negative','complete','retry','defer') THEN
   IF p_action='complete' AND j.stage='logo' AND p_data->>'logo_url' LIKE 'https://cdn.brandfetch.io/domain/%' THEN
     UPDATE public.merchant SET identity=jsonb_set(identity,'{logo_url}',p_data->'logo_url') WHERE id=mid AND identity IS NOT NULL;
   END IF;
   UPDATE public.merchant_enrichment_job SET
    state=CASE WHEN p_action IN ('negative','complete') OR (p_action='retry' AND attempts>=4) THEN 'idle' ELSE 'pending' END,
    available_at=now()+CASE WHEN p_action IN ('negative','complete') OR (p_action='retry' AND attempts>=4) THEN public.merchant_next_retry_at(now())-now()
      WHEN p_action='defer' AND p_data->>'code'='fallback_run_limit' THEN interval '5 minutes' WHEN p_action='defer' THEN interval '1 day' ELSE least(3600,60*power(2,attempts)) * interval '1 second' END,
    attempts=attempts+CASE WHEN p_action='retry' THEN 1 ELSE 0 END,
    last_completed_at=CASE WHEN p_action IN ('negative','complete') OR (p_action='retry' AND attempts>=4) THEN now() ELSE last_completed_at END,
    last_error=left(p_data->>'code',80),owner=NULL,lease_until=NULL,updated_at=now() WHERE merchant_id=mid;
 ELSE RAISE EXCEPTION 'unknown_action'; END IF;
 RETURN 'true'::jsonb;
END $$;


UPDATE public.merchant_enrichment_job j SET available_at=public.merchant_next_retry_at(now()) FROM public.merchant m WHERE m.id=j.merchant_id AND m.identity IS NULL AND j.state='idle';
