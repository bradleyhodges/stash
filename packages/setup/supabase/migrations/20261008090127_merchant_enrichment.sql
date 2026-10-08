-- Shared, service-only enrichment. Financial payloads remain in owner-scoped tables.
CREATE TABLE public.merchant (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 lookup_key text NOT NULL UNIQUE,
 merchant_name text,
 descriptor text NOT NULL,
 country_code text CHECK (country_code ~ '^[A-Z]{2}$'),
 identity jsonb,
 identified_at timestamptz,
 refresh_after timestamptz,
 last_seen_at timestamptz NOT NULL DEFAULT now(),
 created_at timestamptz NOT NULL DEFAULT now(),
 CHECK (identity IS NULL OR jsonb_typeof(identity) = 'object'),
 CHECK (refresh_after IS NULL OR refresh_after >= identified_at + interval '1 year')
);
CREATE TABLE public.merchant_enrichment_job (
 merchant_id uuid PRIMARY KEY REFERENCES public.merchant ON DELETE CASCADE,
 stage text NOT NULL DEFAULT 'identify' CHECK(stage IN ('identify','fallback','logo')),
 state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','processing','idle')),
 available_at timestamptz NOT NULL DEFAULT now(),
 attempts integer NOT NULL DEFAULT 0,
 owner uuid,
 lease_until timestamptz,
 last_error text,
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX merchant_enrichment_ready ON public.merchant_enrichment_job(available_at,merchant_id) WHERE state <> 'idle';
-- Image bytes are separate so transaction reads never load binary data.
CREATE TABLE public.merchant_logo (
 merchant_id uuid PRIMARY KEY REFERENCES public.merchant ON DELETE CASCADE,
 content bytea NOT NULL CHECK(octet_length(content) BETWEEN 12 AND 262144),
 content_type text NOT NULL CHECK(content_type IN ('image/webp','image/png','image/jpeg')),
 sha256 text NOT NULL CHECK(sha256 ~ '^[a-f0-9]{64}$'),
 domain text NOT NULL,
 fetched_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL
);
CREATE TABLE public.merchant_provider_usage (
 provider text NOT NULL CHECK(provider IN ('openai','brandfetch_transaction')),
 period date NOT NULL,
 used integer NOT NULL DEFAULT 0 CHECK(used >= 0),
 PRIMARY KEY(provider,period)
);
ALTER TABLE public.merchant ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.merchant_enrichment_job ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.merchant_logo ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.merchant_provider_usage ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.merchant,public.merchant_enrichment_job,public.merchant_logo,public.merchant_provider_usage FROM PUBLIC,anon,authenticated;
GRANT ALL ON public.merchant,public.merchant_enrichment_job,public.merchant_logo,public.merchant_provider_usage TO service_role;

CREATE FUNCTION public.merchant_safe_label(value text) RETURNS text LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT left(trim(regexp_replace(regexp_replace(regexp_replace(normalize(coalesce(value,''), NFKC),
 '[[:alnum:]._%+-]+@[[:alnum:].-]+\.[[:alpha:]]{2,}', '[email]', 'gi'),
 '[0-9][0-9 -]{6,}[0-9]', '[number]', 'g'), '[[:space:]]+', ' ', 'g')),256)
$$;
CREATE FUNCTION public.merchant_link_transaction() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE n text; d text; c text; k text; mid uuid;
BEGIN
 IF NEW.deleted_at IS NOT NULL THEN RETURN NEW; END IF;
 n := nullif(public.merchant_safe_label(NEW.payload->>'merchant_name'),'');
 IF lower(n) IN ('null','unknown','n/a') THEN n := NULL; END IF;
 d := public.merchant_safe_label(NEW.payload->>'description');
 IF n IS NULL AND d = '' THEN NEW.merchant_id := NULL; RETURN NEW; END IF;
 -- Only explicit country metadata; never infer transaction country from account/currency.
 c := upper(NEW.payload->>'country_code');
 IF c IS NULL OR c !~ '^[A-Z]{2}$' THEN
   c := CASE substring(d FROM ' ([A-Z]{3})$') WHEN 'AUS' THEN 'AU' WHEN 'USA' THEN 'US' WHEN 'GBR' THEN 'GB' WHEN 'NZL' THEN 'NZ' ELSE NULL END;
 END IF;
 k := (CASE WHEN n IS NULL THEN 'descriptor:' ELSE 'name:' END) || lower(coalesce(n,d)) || ':' || coalesce(c,'');
 INSERT INTO public.merchant(lookup_key,merchant_name,descriptor,country_code) VALUES(k,n,d,c)
 ON CONFLICT(lookup_key) DO UPDATE SET last_seen_at=now() RETURNING id INTO mid;
 NEW.merchant_id := mid;
 INSERT INTO public.merchant_enrichment_job(merchant_id) VALUES(mid) ON CONFLICT(merchant_id) DO NOTHING;
 UPDATE public.merchant_enrichment_job j SET state='pending',stage='identify',attempts=0,available_at=now(),last_error=NULL,updated_at=now()
 FROM public.merchant m WHERE j.merchant_id=mid AND m.id=mid AND j.state='idle' AND j.available_at<=now()
 AND (m.identity IS NULL OR m.refresh_after<=now());
 RETURN NEW;
END $$;
ALTER TABLE public.redbark_transaction ADD COLUMN merchant_id uuid REFERENCES public.merchant(id);
CREATE INDEX redbark_transaction_merchant ON public.redbark_transaction(merchant_id,user_redbark_id);
CREATE TRIGGER merchant_link BEFORE INSERT OR UPDATE OF payload,deleted_at ON public.redbark_transaction FOR EACH ROW EXECUTE FUNCTION public.merchant_link_transaction();

-- Each RPC is atomic. Every mutation is fenced by both lease token and expiry.
CREATE FUNCTION public.merchant_enrichment(p_action text,p_owner uuid,p_data jsonb DEFAULT '{}') RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE j public.merchant_enrichment_job; m public.merchant; mid uuid; p text; bucket date; count_used integer; cap integer;
BEGIN
 IF p_owner IS NULL THEN RAISE EXCEPTION 'owner_required'; END IF;
 IF p_action='claim' THEN
   -- Asset licensing has its own lifetime, independent of one-year identity freshness.
   UPDATE public.merchant_enrichment_job q SET stage='logo',state='pending',attempts=0,available_at=now()
   FROM public.merchant x WHERE x.id=q.merchant_id AND x.identity IS NOT NULL AND q.state='idle' AND q.available_at<=now()
   AND NOT EXISTS(SELECT 1 FROM public.merchant_logo l WHERE l.merchant_id=x.id AND l.expires_at>now());
   SELECT q.* INTO j FROM public.merchant_enrichment_job q JOIN public.merchant x ON x.id=q.merchant_id
   WHERE (q.state='pending' OR (q.state='processing' AND q.lease_until<now())) AND q.available_at<=now()
   ORDER BY (x.merchant_name IS NULL),q.available_at,q.merchant_id FOR UPDATE OF q SKIP LOCKED LIMIT 1;
   IF NOT FOUND THEN RETURN 'null'::jsonb; END IF;
   UPDATE public.merchant_enrichment_job SET state='processing',owner=p_owner,lease_until=now()+interval '4 minutes',updated_at=now() WHERE merchant_id=j.merchant_id;
   SELECT * INTO m FROM public.merchant WHERE id=j.merchant_id;
   RETURN jsonb_build_object('id',m.id,'name',m.merchant_name,'descriptor',m.descriptor,'country',m.country_code,'identity',m.identity,'stage',j.stage,'attempts',j.attempts);
 END IF;
 mid := (p_data->>'id')::uuid;
 SELECT * INTO j FROM public.merchant_enrichment_job WHERE merchant_id=mid FOR UPDATE;
 IF NOT FOUND OR j.state<>'processing' OR j.owner IS DISTINCT FROM p_owner OR j.lease_until<=now() THEN RAISE EXCEPTION 'lease_lost'; END IF;
 IF p_action='reserve' THEN
   p := p_data->>'provider';
   IF p='openai' AND j.stage='identify' THEN bucket:=(now() AT TIME ZONE 'UTC')::date; cap:=100;
   ELSIF p='brandfetch_transaction' AND j.stage='fallback' THEN
     IF NOT EXISTS(SELECT 1 FROM public.merchant WHERE id=mid AND country_code IS NOT NULL AND identity IS NULL) THEN RETURN 'false'::jsonb; END IF;
     bucket:=date_trunc('month',now() AT TIME ZONE 'UTC')::date; cap:=100;
   ELSE RAISE EXCEPTION 'invalid_reservation'; END IF;
   INSERT INTO public.merchant_provider_usage(provider,period,used) VALUES(p,bucket,1)
   ON CONFLICT(provider,period) DO UPDATE SET used=public.merchant_provider_usage.used+1 WHERE public.merchant_provider_usage.used<cap
   RETURNING used INTO count_used;
   RETURN to_jsonb(count_used IS NOT NULL);
 ELSIF p_action='identified' THEN
   IF j.stage NOT IN ('identify','fallback') OR jsonb_typeof(p_data->'identity') IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'invalid_identity'; END IF;
   UPDATE public.merchant SET identity=p_data->'identity',identified_at=now(),refresh_after=now()+interval '1 year' WHERE id=mid;
   UPDATE public.merchant_enrichment_job SET stage='logo',state='pending',attempts=0,owner=NULL,lease_until=NULL,available_at=now(),last_error=NULL,updated_at=now() WHERE merchant_id=mid;
 ELSIF p_action='fallback' THEN
   IF j.stage<>'identify' THEN RAISE EXCEPTION 'invalid_stage'; END IF;
   UPDATE public.merchant_enrichment_job SET stage='fallback',state='pending',attempts=0,owner=NULL,lease_until=NULL,available_at=now(),updated_at=now() WHERE merchant_id=mid;
 ELSIF p_action='logo' THEN
   IF j.stage<>'logo' THEN RAISE EXCEPTION 'invalid_stage'; END IF;
   INSERT INTO public.merchant_logo(merchant_id,content,content_type,sha256,domain,expires_at)
   VALUES(mid,decode(p_data->>'base64','base64'),p_data->>'content_type',p_data->>'sha256',p_data->>'domain',now()+interval '30 days')
   ON CONFLICT(merchant_id) DO UPDATE SET content=EXCLUDED.content,content_type=EXCLUDED.content_type,sha256=EXCLUDED.sha256,domain=EXCLUDED.domain,fetched_at=now(),expires_at=EXCLUDED.expires_at;
   UPDATE public.merchant_enrichment_job SET state='idle',available_at=now()+interval '29 days',owner=NULL,lease_until=NULL,last_error=NULL,updated_at=now() WHERE merchant_id=mid;
 ELSIF p_action IN ('negative','complete','retry','defer') THEN
   UPDATE public.merchant_enrichment_job SET
    state=CASE WHEN p_action IN ('negative','complete') OR (p_action='retry' AND attempts>=4) THEN 'idle' ELSE 'pending' END,
    available_at=now()+CASE WHEN p_action IN ('negative','complete') OR (p_action='retry' AND attempts>=4) THEN interval '30 days'
      WHEN p_action='defer' THEN interval '1 day' ELSE least(3600,60*power(2,attempts)) * interval '1 second' END,
    attempts=attempts+CASE WHEN p_action='retry' THEN 1 ELSE 0 END,
    last_error=left(p_data->>'code',80),owner=NULL,lease_until=NULL,updated_at=now() WHERE merchant_id=mid;
 ELSE RAISE EXCEPTION 'unknown_action'; END IF;
 RETURN 'true'::jsonb;
END $$;
REVOKE ALL ON FUNCTION public.merchant_safe_label(text),public.merchant_link_transaction(),public.merchant_enrichment(text,uuid,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.merchant_safe_label(text),public.merchant_link_transaction(),public.merchant_enrichment(text,uuid,jsonb) TO service_role;
UPDATE public.redbark_transaction SET payload=payload WHERE deleted_at IS NULL;
CREATE OR REPLACE VIEW public.redbark_transactions WITH(security_invoker=true) AS
SELECT u.account_id AS source_account_id,t.account_id,t.id,t.date,t.status,t.payload,t.observed_at,t.changed_at,t.user_redbark_id,
 t.merchant_name,t.merchant_category_code,t.reference,t.extended_description,t.merchant_id,m.identity AS merchant_identity
FROM public.redbark_transaction t JOIN public.user_redbark u ON u.id=t.user_redbark_id LEFT JOIN public.merchant m ON m.id=t.merchant_id WHERE t.deleted_at IS NULL;
