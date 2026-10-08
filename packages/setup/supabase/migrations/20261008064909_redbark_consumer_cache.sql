-- Canonical Redbark read cache. No API credentials or webhook secrets belong here.
CREATE TABLE public.redbark_cache_resource (
    source_account_id text NOT NULL,
    kind text NOT NULL,
    scope_id text NOT NULL DEFAULT '',
    resource_id text NOT NULL,
    payload jsonb NOT NULL CHECK (jsonb_typeof(payload) = 'object'),
    seen_cycle uuid NOT NULL,
    observed_at timestamptz NOT NULL DEFAULT now(),
    changed_at timestamptz NOT NULL DEFAULT now(),
    deleted_at timestamptz,
    PRIMARY KEY (source_account_id, kind, scope_id, resource_id)
);
CREATE INDEX redbark_cache_active_scope ON public.redbark_cache_resource
    (source_account_id, kind, scope_id, resource_id) WHERE deleted_at IS NULL;
CREATE INDEX redbark_cache_transaction_date ON public.redbark_cache_resource
    (source_account_id, scope_id, (payload->>'date') DESC, resource_id)
    WHERE kind = 'transaction' AND deleted_at IS NULL;

CREATE TABLE public.redbark_consumer_cycle (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    source_account_id text NOT NULL,
    scheduled_hour timestamptz NOT NULL,
    started_at timestamptz NOT NULL DEFAULT now(),
    finished_at timestamptz,
    status text NOT NULL DEFAULT 'running' CHECK (status IN ('running','succeeded','partial')),
    UNIQUE (source_account_id, scheduled_hour)
);
CREATE UNIQUE INDEX redbark_one_running_cycle ON public.redbark_consumer_cycle(source_account_id) WHERE status = 'running';

CREATE TABLE public.redbark_consumer_task (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    cycle_id uuid NOT NULL REFERENCES public.redbark_consumer_cycle(id) ON DELETE CASCADE,
    job_key text NOT NULL,
    kind text NOT NULL,
    scope_id text NOT NULL DEFAULT '',
    spec jsonb NOT NULL CHECK (jsonb_typeof(spec) = 'object'),
    state jsonb NOT NULL DEFAULT '{}',
    reconcile boolean NOT NULL DEFAULT false,
    priority integer NOT NULL DEFAULT 50,
    status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','completed','skipped','failed')),
    available_at timestamptz NOT NULL DEFAULT now(),
    revision integer NOT NULL DEFAULT 0,
    attempts integer NOT NULL DEFAULT 0,
    pages integer NOT NULL DEFAULT 0,
    rows_seen bigint NOT NULL DEFAULT 0,
    error_code text,
    request_id text,
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (cycle_id, job_key)
);
CREATE INDEX redbark_consumer_pending ON public.redbark_consumer_task(cycle_id, available_at, priority, id) WHERE status = 'pending';
CREATE INDEX redbark_consumer_scope ON public.redbark_consumer_task(cycle_id, kind, scope_id);

CREATE TABLE public.redbark_consumer_lease (
    id boolean PRIMARY KEY DEFAULT true CHECK (id),
    owner uuid NOT NULL,
    expires_at timestamptz NOT NULL
);

ALTER TABLE public.redbark_cache_resource ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.redbark_consumer_cycle ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.redbark_consumer_task ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.redbark_consumer_lease ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.redbark_cache_resource, public.redbark_consumer_cycle,
    public.redbark_consumer_task, public.redbark_consumer_lease FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.redbark_cache_resource, public.redbark_consumer_cycle,
    public.redbark_consumer_task, public.redbark_consumer_lease TO service_role;

-- All mutations are atomic, service-only, and fenced by a database-clock lease.
-- A timed-out invocation cannot commit a page after another worker takes over.
CREATE FUNCTION public.redbark_consumer(p_action text, p_owner uuid, p_data jsonb DEFAULT '{}')
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
    v_cycle public.redbark_consumer_cycle;
    v_task public.redbark_consumer_task;
    v_account text;
    v_profile jsonb;
    v_item jsonb;
    v_count integer;
    v_status text;
BEGIN
    IF p_action = 'acquire' THEN
        INSERT INTO public.redbark_consumer_lease(id, owner, expires_at)
        VALUES (true, p_owner, clock_timestamp() + interval '330 seconds')
        ON CONFLICT (id) DO UPDATE SET owner = EXCLUDED.owner, expires_at = EXCLUDED.expires_at
        WHERE redbark_consumer_lease.expires_at < clock_timestamp();
        GET DIAGNOSTICS v_count = ROW_COUNT;
        RETURN jsonb_build_object('acquired', v_count = 1);
    END IF;
    PERFORM 1 FROM public.redbark_consumer_lease
        WHERE id AND owner = p_owner AND expires_at > clock_timestamp() FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Consumer lease lost' USING ERRCODE = '55000'; END IF;
    IF p_action = 'release' THEN
        DELETE FROM public.redbark_consumer_lease WHERE id AND owner = p_owner;
        RETURN '{}';
    END IF;

    IF p_action = 'enqueue' THEN
        v_profile := p_data->'profile';
        v_account := v_profile->>'id';
        IF v_account IS NULL OR v_profile->>'object' <> 'account' THEN
            RAISE EXCEPTION 'Invalid Redbark account';
        END IF;
        -- Verify a local association, never attach an arbitrary API account to a user.
        IF NOT EXISTS (SELECT 1 FROM public.user_redbark WHERE account_id = v_account) THEN
            RAISE EXCEPTION 'Redbark account has no local association' USING ERRCODE = '22023';
        END IF;
        SELECT * INTO v_cycle FROM public.redbark_consumer_cycle
            WHERE source_account_id = v_account AND status = 'running';
        IF FOUND THEN RETURN jsonb_build_object('cycle_id', v_cycle.id, 'resumed', true); END IF;
        INSERT INTO public.redbark_consumer_cycle(source_account_id, scheduled_hour)
            VALUES (v_account, date_trunc('hour', now())) ON CONFLICT DO NOTHING RETURNING * INTO v_cycle;
        IF NOT FOUND THEN RETURN jsonb_build_object('already_scheduled', true); END IF;
        UPDATE public.user_redbark SET plan = v_profile->>'plan', status = v_profile->>'status',
            entitlements = v_profile->'entitlements', limits = v_profile->'limits', billing = v_profile->'billing',
            timezone = v_profile->>'timezone', api_version = v_profile->>'api_version', modified_at = now()
            WHERE account_id = v_account;
        INSERT INTO public.redbark_cache_resource(source_account_id,kind,resource_id,payload,seen_cycle)
            VALUES(v_account,'account',v_account,v_profile,v_cycle.id)
            ON CONFLICT(source_account_id,kind,scope_id,resource_id) DO UPDATE
            SET payload=EXCLUDED.payload, seen_cycle=EXCLUDED.seen_cycle, observed_at=now(), deleted_at=NULL,
                changed_at=CASE WHEN redbark_cache_resource.payload IS DISTINCT FROM EXCLUDED.payload THEN now() ELSE redbark_cache_resource.changed_at END;
        FOR v_item IN SELECT value FROM jsonb_array_elements(p_data->'jobs') LOOP
            INSERT INTO public.redbark_consumer_task(cycle_id,job_key,kind,scope_id,spec,reconcile,priority)
            VALUES(v_cycle.id,v_item->>'key',v_item->>'kind',v_item->>'scope',v_item,
                (v_item->>'reconcile')::boolean,(v_item->>'priority')::integer) ON CONFLICT DO NOTHING;
        END LOOP;
        -- Non-enumerable hosted flows are rediscovered through events and refreshed by known ID.
        INSERT INTO public.redbark_consumer_task(cycle_id,job_key,kind,scope_id,spec,reconcile,priority)
        SELECT v_cycle.id,'known:'||kind||':'||resource_id,kind,'',
            jsonb_build_object('key','known:'||kind||':'||resource_id,'operation','get_'||kind,
                'input',jsonb_build_object('path',jsonb_build_object('id',resource_id)),
                'kind',kind,'scope','','reconcile',false,'priority',45),false,45
        FROM public.redbark_cache_resource WHERE source_account_id=v_account
            AND kind IN ('link_session','destination_link') AND deleted_at IS NULL
        ON CONFLICT DO NOTHING;
        -- History is operational, bounded to 30 days. Active work is never removed.
        DELETE FROM public.redbark_consumer_cycle WHERE status <> 'running' AND finished_at < now() - interval '30 days';
        RETURN jsonb_build_object('cycle_id',v_cycle.id,'resumed',false);
    END IF;

    v_account := p_data->>'account';
    SELECT * INTO v_cycle FROM public.redbark_consumer_cycle
        WHERE source_account_id = v_account AND status = 'running' FOR UPDATE;
    IF NOT FOUND THEN RETURN jsonb_build_object('idle',true); END IF;
    IF p_action = 'next' THEN
        SELECT * INTO v_task FROM public.redbark_consumer_task
            WHERE cycle_id=v_cycle.id AND status='pending' AND available_at<=now()
            ORDER BY priority, updated_at, id LIMIT 1;
        IF FOUND THEN RETURN jsonb_build_object('task',to_jsonb(v_task),'started_at',v_cycle.started_at); END IF;
        RETURN jsonb_build_object('waiting', EXISTS(SELECT 1 FROM public.redbark_consumer_task WHERE cycle_id=v_cycle.id AND status='pending'));
    END IF;

    IF p_action IN ('commit','fail') THEN
        SELECT * INTO v_task FROM public.redbark_consumer_task
            WHERE id=(p_data->>'task_id')::uuid AND cycle_id=v_cycle.id AND status='pending' FOR UPDATE;
        IF NOT FOUND OR v_task.revision IS DISTINCT FROM (p_data->>'revision')::integer THEN
            RAISE EXCEPTION 'Stale task revision' USING ERRCODE='55000';
        END IF;
        IF p_action='fail' THEN
            IF p_data->>'code' IN ('resource_missing','resource_not_found')
                AND v_task.spec->>'operation' IN ('get_link_session','get_destination_link') THEN
                UPDATE public.redbark_cache_resource SET deleted_at=now()
                WHERE source_account_id=v_account AND kind=v_task.kind
                    AND resource_id=v_task.spec#>>'{input,path,id}' AND deleted_at IS NULL;
            END IF;
            v_status := CASE WHEN (p_data->>'skip')::boolean THEN 'skipped'
                WHEN (p_data->>'retry')::boolean AND v_task.attempts<4 THEN 'pending' ELSE 'failed' END;
            UPDATE public.redbark_consumer_task SET status=v_status, attempts=attempts+1,
                revision=revision+1, updated_at=now(),
                available_at=now()+make_interval(secs=>LEAST(86400,GREATEST(1,(p_data->>'delay_seconds')::integer))),
                error_code=left(p_data->>'code',100),request_id=left(p_data->>'request_id',100)
                WHERE id=v_task.id;
            RETURN jsonb_build_object('status',v_status);
        END IF;
        IF jsonb_array_length(p_data->'records')>1000 OR jsonb_array_length(p_data->'children')>1000 THEN
            RAISE EXCEPTION 'Page exceeds consumer batch limit';
        END IF;
        FOR v_item IN SELECT value FROM jsonb_array_elements(p_data->'records') LOOP
            INSERT INTO public.redbark_cache_resource(source_account_id,kind,scope_id,resource_id,payload,seen_cycle)
            VALUES(v_account,v_task.kind,v_task.scope_id,v_item->>'id',v_item->'payload',v_cycle.id)
            ON CONFLICT(source_account_id,kind,scope_id,resource_id) DO UPDATE SET payload=EXCLUDED.payload,
                seen_cycle=EXCLUDED.seen_cycle,observed_at=now(),deleted_at=NULL,
                changed_at=CASE WHEN redbark_cache_resource.payload IS DISTINCT FROM EXCLUDED.payload THEN now() ELSE redbark_cache_resource.changed_at END;
        END LOOP;
        FOR v_item IN SELECT value FROM jsonb_array_elements(p_data->'children') LOOP
            INSERT INTO public.redbark_consumer_task(cycle_id,job_key,kind,scope_id,spec,reconcile,priority)
            VALUES(v_cycle.id,v_item->>'key',v_item->>'kind',v_item->>'scope',v_item,
                (v_item->>'reconcile')::boolean,(v_item->>'priority')::integer) ON CONFLICT DO NOTHING;
        END LOOP;
        UPDATE public.redbark_consumer_task SET state=p_data->'state',revision=revision+1,pages=pages+1,
            rows_seen=rows_seen+jsonb_array_length(p_data->'records'),attempts=0,error_code=NULL,request_id=NULL,
            updated_at=now(),status=CASE WHEN (p_data->>'complete')::boolean THEN 'completed' ELSE 'pending' END
            WHERE id=v_task.id;
        RETURN '{}';
    END IF;

    IF p_action='finish' THEN
        IF EXISTS(SELECT 1 FROM public.redbark_consumer_task WHERE cycle_id=v_cycle.id AND status='pending') THEN
            RETURN jsonb_build_object('status','pending');
        END IF;
        -- Deletions are limited to scopes whose ENTIRE scan and enrichment succeeded.
        -- Tombstones preserve recoverability; unavailable/permission-denied scopes stay intact.
        UPDATE public.redbark_cache_resource r SET deleted_at=now()
        WHERE r.source_account_id=v_account AND r.seen_cycle<>v_cycle.id AND r.deleted_at IS NULL
        AND EXISTS (SELECT 1 FROM public.redbark_consumer_task t WHERE t.cycle_id=v_cycle.id
            AND t.kind=r.kind AND t.scope_id=r.scope_id GROUP BY t.kind,t.scope_id
            HAVING bool_and(t.status='completed') AND bool_or(t.reconcile));
        -- A confirmed deleted parent also removes its owned children from active reads.
        UPDATE public.redbark_cache_resource child SET deleted_at=now()
        WHERE child.source_account_id=v_account AND child.deleted_at IS NULL AND EXISTS(
            SELECT 1 FROM public.redbark_cache_resource parent WHERE parent.source_account_id=v_account
            AND parent.deleted_at IS NOT NULL AND parent.resource_id=child.scope_id
            AND ((parent.kind='account_item' AND child.kind IN ('balance','account_details','transaction','holding','trade'))
              OR (parent.kind='sync' AND child.kind IN ('sync_run','category_mapping'))
              OR (parent.kind='ruleset' AND child.kind='rule')
              OR (parent.kind='destination' AND child.kind='destination_resource')));
        v_status := CASE WHEN EXISTS(SELECT 1 FROM public.redbark_consumer_task WHERE cycle_id=v_cycle.id AND status<>'completed') THEN 'partial' ELSE 'succeeded' END;
        UPDATE public.redbark_consumer_cycle SET status=v_status,finished_at=now() WHERE id=v_cycle.id;
        IF v_status='succeeded' THEN UPDATE public.user_redbark SET last_synced_at=now() WHERE account_id=v_account; END IF;
        RETURN jsonb_build_object('status',v_status,'cycle_id',v_cycle.id,
            'tasks',(SELECT count(*) FROM public.redbark_consumer_task WHERE cycle_id=v_cycle.id),
            'failed',(SELECT count(*) FROM public.redbark_consumer_task WHERE cycle_id=v_cycle.id AND status='failed'),
            'skipped',(SELECT count(*) FROM public.redbark_consumer_task WHERE cycle_id=v_cycle.id AND status='skipped'));
    END IF;
    RAISE EXCEPTION 'Unknown consumer action' USING ERRCODE='22023';
END;
$$;
REVOKE ALL ON FUNCTION public.redbark_consumer(text,uuid,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.redbark_consumer(text,uuid,jsonb) TO service_role;

CREATE VIEW public.redbark_cached_accounts WITH (security_invoker=true) AS
SELECT source_account_id,resource_id AS id,payload,observed_at,changed_at
FROM public.redbark_cache_resource WHERE kind='account_item' AND deleted_at IS NULL;
CREATE VIEW public.redbark_cached_transactions WITH (security_invoker=true) AS
SELECT source_account_id,scope_id AS account_id,resource_id AS id,payload->>'date' AS date,
    payload->>'status' AS status,payload,observed_at,changed_at
FROM public.redbark_cache_resource WHERE kind='transaction' AND deleted_at IS NULL;
CREATE VIEW public.redbark_consumer_health WITH (security_invoker=true) AS
SELECT c.*,count(t.id) AS task_count,count(t.id) FILTER(WHERE t.status='pending') AS pending,
    count(t.id) FILTER(WHERE t.status='failed') AS failed,count(t.id) FILTER(WHERE t.status='skipped') AS skipped,
    coalesce(sum(t.rows_seen),0) AS rows_seen,min(t.available_at) FILTER(WHERE t.status='pending') AS next_attempt_at
FROM public.redbark_consumer_cycle c LEFT JOIN public.redbark_consumer_task t ON t.cycle_id=c.id GROUP BY c.id;
REVOKE ALL ON public.redbark_cached_accounts,public.redbark_cached_transactions,public.redbark_consumer_health FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.redbark_cached_accounts,public.redbark_cached_transactions,public.redbark_consumer_health TO service_role;

COMMENT ON TABLE public.redbark_cache_resource IS 'Authoritative read cache, tenant-scoped by Redbark account. Full resource payloads; soft deletion only after a complete successful scope scan.';
COMMENT ON FUNCTION public.redbark_consumer(text,uuid,jsonb) IS 'Service-only fenced queue and cache transaction boundary. Never expose directly to application users.';
