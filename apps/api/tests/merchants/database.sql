-- Rollback-only assertions. No provider requests are made.
BEGIN;
UPDATE public.merchant_enrichment_job SET state='idle',available_at=now()+interval '10 years';
DELETE FROM public.merchant_provider_usage WHERE provider='brandfetch_transaction_day';
DO $$
DECLARE mid uuid; owner_id uuid:=gen_random_uuid(); other_id uuid:=gen_random_uuid(); result jsonb;
BEGIN
 INSERT INTO public.merchant(lookup_key,merchant_name,descriptor,country_code) VALUES('test:'||gen_random_uuid(),'Fixture','Fixture AUS','AU') RETURNING id INTO mid;
 INSERT INTO public.merchant_enrichment_job(merchant_id) VALUES(mid);
 ASSERT public.merchant_enrichment('claim',owner_id,'{"only_logos":true}')='null'::jsonb,'image-only pass never dispatches identification';
 result:=public.merchant_enrichment('claim',owner_id);
 ASSERT result->>'id'=mid::text,'claim';
 ASSERT result->>'researchAttempt'='0','initial research pass';
 INSERT INTO public.merchant_provider_usage(provider,period,used) VALUES('openai',(now() AT TIME ZONE 'UTC')::date,500) ON CONFLICT(provider,period) DO UPDATE SET used=500;
 ASSERT public.merchant_enrichment('reserve',owner_id,jsonb_build_object('id',mid,'provider','openai'))='false'::jsonb,'normal daily cap retained';
 ASSERT public.merchant_enrichment('reserve',owner_id,jsonb_build_object('id',mid,'provider','openai','daily_cap',5000))='true'::jsonb,'operator backfill cap';
 ASSERT (SELECT used=501 FROM public.merchant_provider_usage WHERE provider='openai' AND period=(now() AT TIME ZONE 'UTC')::date),'backfill never resets usage';
 PERFORM public.merchant_enrichment('research',owner_id,jsonb_build_object('id',mid));
 result:=public.merchant_enrichment('claim',owner_id);
 ASSERT result->>'researchAttempt'='1','deeper research persisted';
 BEGIN
  PERFORM public.merchant_enrichment('research',owner_id,jsonb_build_object('id',mid));
  RAISE EXCEPTION 'unbounded research';
 EXCEPTION WHEN raise_exception THEN ASSERT SQLERRM='invalid_research_pass'; END;
 ASSERT public.merchant_enrichment('claim',other_id)='null'::jsonb,'exclusive lease';
 BEGIN
  PERFORM public.merchant_enrichment('negative',other_id,jsonb_build_object('id',mid));
  RAISE EXCEPTION 'unfenced mutation';
 EXCEPTION WHEN raise_exception THEN ASSERT SQLERRM='lease_lost'; END;
 PERFORM public.merchant_enrichment('fallback',owner_id,jsonb_build_object('id',mid));
 PERFORM public.merchant_enrichment('claim',owner_id);
 INSERT INTO public.merchant_provider_usage(provider,period,used) VALUES('brandfetch_transaction',date_trunc('month',now() AT TIME ZONE 'UTC')::date,99)
 ON CONFLICT(provider,period) DO UPDATE SET used=99;
 ASSERT public.merchant_enrichment('reserve',owner_id,jsonb_build_object('id',mid,'provider','brandfetch_transaction'))='true'::jsonb;
 ASSERT public.merchant_enrichment('reserve',owner_id,jsonb_build_object('id',mid,'provider','brandfetch_transaction'))='false'::jsonb,'100 hard cap';
 UPDATE public.merchant_provider_usage SET used=0 WHERE provider='brandfetch_transaction';
 UPDATE public.merchant_provider_usage SET used=3 WHERE provider='brandfetch_transaction_day';
 ASSERT public.merchant_enrichment('reserve',owner_id,jsonb_build_object('id',mid,'provider','brandfetch_transaction'))='true'::jsonb,'available monthly budget is not blocked by artificial daily cap';
 ASSERT (SELECT used=1 FROM public.merchant_provider_usage WHERE provider='brandfetch_transaction' AND period=date_trunc('month',now() AT TIME ZONE 'UTC')::date),'fallback still consumes monthly quota';
 PERFORM public.merchant_enrichment('identified',owner_id,jsonb_build_object('id',mid,'identity',jsonb_build_object('brand','Fixture')));
 ASSERT (SELECT refresh_after >= identified_at+interval '1 year' FROM public.merchant WHERE id=mid),'one year minimum';
 PERFORM public.merchant_enrichment('claim',owner_id);
 PERFORM public.merchant_enrichment('negative',owner_id,jsonb_build_object('id',mid));
 ASSERT (SELECT identity->>'brand'='Fixture' FROM public.merchant WHERE id=mid),'stale identity retained';
 ASSERT NOT has_table_privilege('anon','public.merchant','SELECT'),'private merchant cache';
 ASSERT NOT has_table_privilege('authenticated','public.merchant_logo','SELECT'),'private image cache';
 ASSERT NOT has_function_privilege('anon','public.merchant_enrichment(text,uuid,jsonb)','EXECUTE'),'private queue';
 ASSERT public.merchant_safe_label('Example 123456789 test@example.com')='Example [number] [email]','redaction';
 UPDATE public.merchant_enrichment_job SET state='processing',owner=other_id,lease_until=now()-interval '1 second',available_at=now() WHERE merchant_id=mid;
 ASSERT public.merchant_enrichment('claim',owner_id)->>'id'=mid::text,'expired lease reclaimed';
 PERFORM public.merchant_enrichment('logo',owner_id,jsonb_build_object('id',mid,'base64',encode(convert_to('RIFF0000WEBPtest','UTF8'),'base64'),'content_type','image/webp','sha256',repeat('a',64),'domain','example.com'));
 ASSERT (SELECT content=convert_to('RIFF0000WEBPtest','UTF8') FROM public.merchant_logo WHERE merchant_id=mid),'binary round-trip';
 UPDATE public.merchant_enrichment_job SET stage='identify',state='pending',available_at=now() WHERE merchant_id=mid;
 PERFORM public.merchant_enrichment('claim',owner_id);
 PERFORM public.merchant_enrichment('identified',owner_id,jsonb_build_object('id',mid,'identity',jsonb_build_object('brand','Changed','domain','changed.example')));
 ASSERT NOT EXISTS(SELECT 1 FROM public.merchant_logo WHERE merchant_id=mid),'changed identity invalidates logo';
 PERFORM public.merchant_enrichment('claim',owner_id);
 PERFORM public.merchant_enrichment('complete',owner_id,jsonb_build_object('id',mid,'logo_url','https://cdn.brandfetch.io/domain/example.com?c=public-client','code','logo_cache_not_authorized'));
 ASSERT (SELECT identity->>'logo_url'='https://cdn.brandfetch.io/domain/example.com?c=public-client' FROM public.merchant WHERE id=mid),'logo metadata retained';
 UPDATE public.merchant SET identity=NULL WHERE id=mid;
 UPDATE public.merchant_enrichment_job SET state='idle',available_at=now()-interval '1 second',research_attempt=1 WHERE merchant_id=mid;
 result:=public.merchant_enrichment('claim',owner_id);
 ASSERT result->>'id'=mid::text AND result->>'stage'='identify' AND result->>'researchAttempt'='0','monthly retry without another ingest';
 ASSERT (SELECT last_attempted_at=now() FROM public.merchant_enrichment_job WHERE merchant_id=mid),'attempt timestamp';
 PERFORM public.merchant_enrichment('negative',owner_id,jsonb_build_object('id',mid));
 ASSERT (SELECT last_completed_at=now() AND available_at>=((date_trunc('month',now() AT TIME ZONE 'UTC')+interval '1 month') AT TIME ZONE 'UTC') FROM public.merchant_enrichment_job WHERE merchant_id=mid),'completion and monthly retry recorded';
 PERFORM public.merchant_enrichment('prepare_backfill',owner_id);
 ASSERT (SELECT state='pending' AND stage='identify' AND research_attempt=0 FROM public.merchant_enrichment_job WHERE merchant_id=mid),'full backfill preparation';
END $$;
DO $$
DECLARE samples timestamptz[];
BEGIN
 SELECT array_agg(public.merchant_next_retry_at('2026-10-09T00:00:00Z')) INTO samples FROM generate_series(1,1000);
 ASSERT (SELECT bool_and(t>='2026-11-01T00:00:00Z' AND t<'2026-12-01T00:00:00Z') FROM unnest(samples) t),'retry always in following UTC month';
 ASSERT (SELECT count(DISTINCT date_trunc('day',t AT TIME ZONE 'UTC'))>20 FROM unnest(samples) t),'retry load distributed across month';
 ASSERT NOT has_function_privilege('anon','public.merchant_next_retry_at(timestamptz)','EXECUTE'),'retry helper private';
END $$;
DO $$
DECLARE first_id uuid; second_id uuid; t record; iteration integer:=0;
BEGIN
 FOR t IN SELECT user_redbark_id,account_id,id FROM public.redbark_transaction WHERE deleted_at IS NULL LIMIT 2 LOOP
  iteration:=iteration+1;
  UPDATE public.redbark_transaction SET payload=payload||jsonb_build_object('merchant_name',CASE WHEN iteration=1 THEN ' Shared Fixture ' ELSE 'shared fixture' END,'country_code','AU')
  WHERE user_redbark_id=t.user_redbark_id AND account_id=t.account_id AND id=t.id RETURNING merchant_id INTO second_id;
  IF iteration=1 THEN first_id:=second_id; END IF;
 END LOOP;
 ASSERT iteration=2 AND first_id=second_id,'transactions share normalized merchant';
 ASSERT (SELECT count(*)=1 FROM public.merchant_enrichment_job WHERE merchant_id=first_id),'one job per shared merchant';
END $$;
ROLLBACK;
