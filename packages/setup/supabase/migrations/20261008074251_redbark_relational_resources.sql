-- Preserve ingestion checkpoints while exposing real, tenant-linked domain tables.
LOCK TABLE public.redbark_consumer_lease IN EXCLUSIVE MODE;
ALTER TABLE public.redbark_cache_resource RENAME TO redbark_resource;
ALTER INDEX public.redbark_cache_resource_pkey RENAME TO redbark_resource_pkey;
ALTER INDEX public.redbark_cache_active_scope RENAME TO redbark_resource_active_scope;
ALTER INDEX public.redbark_cache_transaction_date RENAME TO redbark_resource_transaction_date;

ALTER TABLE public.user_redbark
    ADD COLUMN payload jsonb,
    ADD COLUMN observed_at timestamptz,
    ADD CONSTRAINT user_redbark_user_account_key UNIQUE ("user", account_id),
    ADD CONSTRAINT user_redbark_id_user_key UNIQUE (id, "user");
CREATE INDEX user_redbark_account_id_idx ON public.user_redbark(account_id);

CREATE TABLE public.redbark_institution (
    user_redbark_id text NOT NULL REFERENCES public.user_redbark(id) ON DELETE CASCADE,
    provider text NOT NULL,
    id text NOT NULL,
    payload jsonb NOT NULL CHECK (jsonb_typeof(payload)='object'),
    name text GENERATED ALWAYS AS (payload->>'name') STORED,
    logo text GENERATED ALWAYS AS (payload->>'logo') STORED,
    country text GENERATED ALWAYS AS (payload->>'country') STORED,
    type text GENERATED ALWAYS AS (payload->>'type') STORED,
    available boolean GENERATED ALWAYS AS ((payload->>'available')::boolean) STORED,
    directory_observed_at timestamptz,
    observed_at timestamptz NOT NULL,
    changed_at timestamptz NOT NULL,
    deleted_at timestamptz,
    PRIMARY KEY(user_redbark_id,provider,id)
);

ALTER TABLE public.redbark_account
    ADD COLUMN user_redbark_id text,
    ADD COLUMN payload jsonb,
    ADD COLUMN observed_at timestamptz,
    ADD COLUMN changed_at timestamptz,
    ADD COLUMN deleted_at timestamptz;
-- Only backfill ownership when an existing source snapshot proves the association.
UPDATE public.redbark_account a SET user_redbark_id=u.id
FROM public.user_redbark u, public.redbark_resource r
WHERE a."user"=u."user" AND r.source_account_id=u.account_id
    AND r.kind='account_item' AND r.resource_id=a.id;
ALTER TABLE public.redbark_account ALTER COLUMN user_redbark_id SET NOT NULL;
ALTER TABLE public.redbark_account DROP CONSTRAINT redbark_account_pkey;
ALTER TABLE public.redbark_account
    ADD PRIMARY KEY(user_redbark_id,id),
    ADD CONSTRAINT redbark_account_owner_fkey FOREIGN KEY(user_redbark_id,"user")
        REFERENCES public.user_redbark(id,"user") ON DELETE CASCADE;
CREATE INDEX redbark_account_user_idx ON public.redbark_account("user");
CREATE INDEX redbark_account_institution_idx ON public.redbark_account(user_redbark_id,provider,institution_id);

CREATE TABLE public.redbark_category (
    user_redbark_id text NOT NULL REFERENCES public.user_redbark(id) ON DELETE CASCADE,
    id text NOT NULL,
    payload jsonb NOT NULL CHECK(jsonb_typeof(payload)='object'),
    name text GENERATED ALWAYS AS (payload->>'name') STORED,
    source_parent_id text GENERATED ALWAYS AS (payload->>'parent') STORED,
    parent_id text,
    icon text GENERATED ALWAYS AS (payload->>'icon') STORED,
    color text GENERATED ALWAYS AS (payload->>'color') STORED,
    position integer GENERATED ALWAYS AS ((payload->>'position')::integer) STORED,
    archived boolean GENERATED ALWAYS AS ((payload->>'archived')::boolean) STORED,
    observed_at timestamptz NOT NULL,
    changed_at timestamptz NOT NULL,
    deleted_at timestamptz,
    PRIMARY KEY(user_redbark_id,id),
    FOREIGN KEY(user_redbark_id,parent_id) REFERENCES public.redbark_category(user_redbark_id,id)
);
CREATE INDEX redbark_category_parent_idx ON public.redbark_category(user_redbark_id,parent_id);
CREATE INDEX redbark_category_source_parent_idx ON public.redbark_category(user_redbark_id,source_parent_id);

CREATE TABLE public.redbark_account_details (
    user_redbark_id text NOT NULL REFERENCES public.user_redbark(id) ON DELETE CASCADE,
    account_id text NOT NULL,
    payload jsonb NOT NULL CHECK(jsonb_typeof(payload)='object'),
    product_name text GENERATED ALWAYS AS (payload->>'product_name') STORED,
    deposit_rate text GENERATED ALWAYS AS (payload->>'deposit_rate') STORED,
    lending_rate text GENERATED ALWAYS AS (payload->>'lending_rate') STORED,
    observed_at timestamptz NOT NULL,
    changed_at timestamptz NOT NULL,
    deleted_at timestamptz,
    PRIMARY KEY(user_redbark_id,account_id),
    FOREIGN KEY(user_redbark_id,account_id) REFERENCES public.redbark_account(user_redbark_id,id) ON DELETE CASCADE
);

CREATE TABLE public.redbark_balance (
    user_redbark_id text NOT NULL REFERENCES public.user_redbark(id) ON DELETE CASCADE,
    account_id text NOT NULL,
    payload jsonb NOT NULL CHECK(jsonb_typeof(payload)='object'),
    current_amount numeric GENERATED ALWAYS AS ((payload#>>'{current,amount}')::numeric) STORED,
    available_amount numeric GENERATED ALWAYS AS ((payload#>>'{available,amount}')::numeric) STORED,
    currency text GENERATED ALWAYS AS (payload->>'currency') STORED,
    freshness text GENERATED ALWAYS AS (payload->>'freshness') STORED,
    observed_at timestamptz NOT NULL,
    changed_at timestamptz NOT NULL,
    deleted_at timestamptz,
    PRIMARY KEY(user_redbark_id,account_id),
    FOREIGN KEY(user_redbark_id,account_id) REFERENCES public.redbark_account(user_redbark_id,id) ON DELETE CASCADE
);

CREATE TABLE public.redbark_holding (
    user_redbark_id text NOT NULL REFERENCES public.user_redbark(id) ON DELETE CASCADE,
    account_id text NOT NULL,
    id text NOT NULL,
    payload jsonb NOT NULL CHECK(jsonb_typeof(payload)='object'),
    instrument_id text GENERATED ALWAYS AS (payload->>'instrument_id') STORED,
    symbol text GENERATED ALWAYS AS (payload->>'symbol') STORED,
    name text GENERATED ALWAYS AS (payload->>'name') STORED,
    currency text GENERATED ALWAYS AS (payload->>'currency') STORED,
    quantity numeric GENERATED ALWAYS AS ((payload->>'quantity')::numeric) STORED,
    observed_at timestamptz NOT NULL,
    changed_at timestamptz NOT NULL,
    deleted_at timestamptz,
    PRIMARY KEY(user_redbark_id,account_id,id),
    FOREIGN KEY(user_redbark_id,account_id) REFERENCES public.redbark_account(user_redbark_id,id) ON DELETE CASCADE
);

CREATE TABLE public.redbark_trade (
    user_redbark_id text NOT NULL REFERENCES public.user_redbark(id) ON DELETE CASCADE,
    account_id text NOT NULL,
    id text NOT NULL,
    payload jsonb NOT NULL CHECK(jsonb_typeof(payload)='object'),
    symbol text GENERATED ALWAYS AS (payload->>'symbol') STORED,
    type text GENERATED ALWAYS AS (payload->>'type') STORED,
    currency text GENERATED ALWAYS AS (payload->>'currency') STORED,
    quantity numeric GENERATED ALWAYS AS ((payload->>'quantity')::numeric) STORED,
    trade_date text GENERATED ALWAYS AS (payload->>'trade_date') STORED,
    settlement_date text GENERATED ALWAYS AS (payload->>'settlement_date') STORED,
    observed_at timestamptz NOT NULL,
    changed_at timestamptz NOT NULL,
    deleted_at timestamptz,
    PRIMARY KEY(user_redbark_id,account_id,id),
    FOREIGN KEY(user_redbark_id,account_id) REFERENCES public.redbark_account(user_redbark_id,id) ON DELETE CASCADE
);
CREATE INDEX redbark_trade_date_idx ON public.redbark_trade(user_redbark_id,account_id,trade_date DESC,id) WHERE deleted_at IS NULL;

CREATE TABLE public.redbark_transaction (
    user_redbark_id text NOT NULL REFERENCES public.user_redbark(id) ON DELETE CASCADE,
    account_id text NOT NULL,
    id text NOT NULL,
    payload jsonb NOT NULL CHECK(jsonb_typeof(payload)='object'),
    category_id text,
    source_category_id text GENERATED ALWAYS AS (payload->>'category') STORED,
    date text GENERATED ALWAYS AS (payload->>'date') STORED,
    status text GENERATED ALWAYS AS (payload->>'status') STORED,
    description text GENERATED ALWAYS AS (payload->>'description') STORED,
    amount numeric GENERATED ALWAYS AS ((payload#>>'{amount,amount}')::numeric) STORED,
    currency text GENERATED ALWAYS AS (payload#>>'{amount,currency}') STORED,
    observed_at timestamptz NOT NULL,
    changed_at timestamptz NOT NULL,
    deleted_at timestamptz,
    PRIMARY KEY(user_redbark_id,account_id,id),
    FOREIGN KEY(user_redbark_id,account_id) REFERENCES public.redbark_account(user_redbark_id,id) ON DELETE CASCADE,
    FOREIGN KEY(user_redbark_id,category_id) REFERENCES public.redbark_category(user_redbark_id,id)
);
CREATE INDEX redbark_transaction_date_idx ON public.redbark_transaction(user_redbark_id,account_id,date DESC,id) WHERE deleted_at IS NULL;
CREATE INDEX redbark_transaction_category_idx ON public.redbark_transaction(user_redbark_id,category_id);
CREATE INDEX redbark_transaction_source_category_idx ON public.redbark_transaction(user_redbark_id,source_category_id);

-- One projection boundary is used by ingestion, tombstones, backfill and new user links.
-- No network calls and no independently committed dual writes.
CREATE FUNCTION public.redbark_project_resource(r public.redbark_resource, p_link_id text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE
    u public.user_redbark;
    target_table text;
    institution jsonb;
BEGIN
    IF r.kind NOT IN ('account','account_item','institution','category','balance','account_details','holding','trade','transaction') THEN RETURN; END IF;
    FOR u IN SELECT * FROM public.user_redbark WHERE account_id=r.source_account_id AND (p_link_id IS NULL OR id=p_link_id) LOOP
        IF r.kind='account' THEN
            UPDATE public.user_redbark SET payload=r.payload,observed_at=r.observed_at,
                plan=r.payload->>'plan',status=r.payload->>'status',entitlements=r.payload->'entitlements',
                limits=r.payload->'limits',billing=r.payload->'billing',timezone=r.payload->>'timezone',
                api_version=r.payload->>'api_version',modified_at=r.observed_at WHERE id=u.id;
        ELSIF r.kind='institution' THEN
            INSERT INTO public.redbark_institution(user_redbark_id,provider,id,payload,directory_observed_at,observed_at,changed_at,deleted_at)
            VALUES(u.id,r.payload->>'provider',r.payload->>'id',r.payload,r.observed_at,r.observed_at,r.changed_at,r.deleted_at)
            ON CONFLICT(user_redbark_id,provider,id) DO UPDATE SET payload=EXCLUDED.payload,
                directory_observed_at=EXCLUDED.directory_observed_at,observed_at=EXCLUDED.observed_at,
                changed_at=EXCLUDED.changed_at,deleted_at=EXCLUDED.deleted_at;
        ELSIF r.kind='account_item' THEN
            institution:=r.payload->'institution';
            IF institution->>'id' IS NOT NULL THEN
                -- The account supplies real institution identity even if its directory is unavailable.
                INSERT INTO public.redbark_institution(user_redbark_id,provider,id,payload,observed_at,changed_at)
                VALUES(u.id,r.payload->>'provider',institution->>'id',institution,r.observed_at,r.changed_at)
                ON CONFLICT(user_redbark_id,provider,id) DO NOTHING;
            END IF;
            INSERT INTO public.redbark_account(user_redbark_id,id,"user",connection,provider,category,name,type,
                account_number,currency,status,institution_id,institution_name,institution_logo,is_livemode,last_updated_at,
                payload,observed_at,changed_at,deleted_at)
            VALUES(u.id,r.resource_id,u."user",r.payload->>'connection',r.payload->>'provider',r.payload->>'category',
                r.payload->>'name',r.payload->>'type',r.payload->>'account_number',r.payload->>'currency',r.payload->>'status',
                institution->>'id',institution->>'name',institution->>'logo',(r.payload->>'livemode')::boolean,
                (r.payload->>'last_updated_at')::timestamptz,r.payload,r.observed_at,r.changed_at,r.deleted_at)
            ON CONFLICT(user_redbark_id,id) DO UPDATE SET connection=EXCLUDED.connection,provider=EXCLUDED.provider,
                category=EXCLUDED.category,name=EXCLUDED.name,type=EXCLUDED.type,account_number=EXCLUDED.account_number,
                currency=EXCLUDED.currency,status=EXCLUDED.status,institution_id=EXCLUDED.institution_id,
                institution_name=EXCLUDED.institution_name,institution_logo=EXCLUDED.institution_logo,
                is_livemode=EXCLUDED.is_livemode,last_updated_at=EXCLUDED.last_updated_at,payload=EXCLUDED.payload,
                observed_at=EXCLUDED.observed_at,changed_at=EXCLUDED.changed_at,deleted_at=EXCLUDED.deleted_at;
        ELSIF r.kind='category' THEN
            INSERT INTO public.redbark_category(user_redbark_id,id,payload,parent_id,observed_at,changed_at,deleted_at)
            VALUES(u.id,r.resource_id,r.payload,
                (SELECT id FROM public.redbark_category WHERE user_redbark_id=u.id AND id=r.payload->>'parent'),
                r.observed_at,r.changed_at,r.deleted_at)
            ON CONFLICT(user_redbark_id,id) DO UPDATE SET payload=EXCLUDED.payload,parent_id=EXCLUDED.parent_id,
                observed_at=EXCLUDED.observed_at,changed_at=EXCLUDED.changed_at,deleted_at=EXCLUDED.deleted_at;
            -- Parents may arrive on later pages. Link them when observed without inventing rows.
            UPDATE public.redbark_category SET parent_id=r.resource_id
                WHERE user_redbark_id=u.id AND source_parent_id=r.resource_id AND parent_id IS DISTINCT FROM r.resource_id;
            UPDATE public.redbark_transaction SET category_id=r.resource_id
                WHERE user_redbark_id=u.id AND source_category_id=r.resource_id AND category_id IS DISTINCT FROM r.resource_id;
        ELSE
            IF r.payload->>'account' IS DISTINCT FROM r.scope_id THEN
                RAISE EXCEPTION 'Resource account does not match scope' USING ERRCODE='22023';
            END IF;
            target_table:='redbark_'||r.kind; -- Restricted by the allowlist above, never caller SQL.
            IF r.kind IN ('balance','account_details') THEN
                EXECUTE format('INSERT INTO public.%I(user_redbark_id,account_id,payload,observed_at,changed_at,deleted_at)
                    VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(user_redbark_id,account_id) DO UPDATE
                    SET payload=EXCLUDED.payload,observed_at=EXCLUDED.observed_at,changed_at=EXCLUDED.changed_at,deleted_at=EXCLUDED.deleted_at',target_table)
                USING u.id,r.scope_id,r.payload,r.observed_at,r.changed_at,r.deleted_at;
            ELSE
                EXECUTE format('INSERT INTO public.%I(user_redbark_id,account_id,id,payload,observed_at,changed_at,deleted_at)
                    VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(user_redbark_id,account_id,id) DO UPDATE
                    SET payload=EXCLUDED.payload,observed_at=EXCLUDED.observed_at,changed_at=EXCLUDED.changed_at,deleted_at=EXCLUDED.deleted_at',target_table)
                USING u.id,r.scope_id,r.resource_id,r.payload,r.observed_at,r.changed_at,r.deleted_at;
                IF r.kind='transaction' THEN
                    UPDATE public.redbark_transaction SET category_id=(SELECT id FROM public.redbark_category
                        WHERE user_redbark_id=u.id AND id=r.payload->>'category')
                    WHERE user_redbark_id=u.id AND account_id=r.scope_id AND id=r.resource_id;
                END IF;
            END IF;
        END IF;
    END LOOP;
END;
$$;
REVOKE ALL ON FUNCTION public.redbark_project_resource(public.redbark_resource,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.redbark_project_resource(public.redbark_resource,text) TO service_role;

CREATE FUNCTION public.redbark_resource_project_trigger() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
BEGIN
    PERFORM public.redbark_project_resource(NEW);
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.redbark_resource_project_trigger() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER redbark_resource_project AFTER INSERT OR UPDATE ON public.redbark_resource
    FOR EACH ROW EXECUTE FUNCTION public.redbark_resource_project_trigger();

-- Backfill in dependency order; the whole migration rolls back on invalid relationships.
DO $$
DECLARE r public.redbark_resource;
BEGIN
    FOR r IN SELECT * FROM public.redbark_resource ORDER BY
        CASE kind WHEN 'account' THEN 0 WHEN 'institution' THEN 1 WHEN 'account_item' THEN 2 WHEN 'category' THEN 3 ELSE 4 END LOOP
        PERFORM public.redbark_project_resource(r);
    END LOOP;
END;
$$;
ALTER TABLE public.redbark_account ADD CONSTRAINT redbark_account_institution_fkey
    FOREIGN KEY(user_redbark_id,provider,institution_id) REFERENCES public.redbark_institution(user_redbark_id,provider,id);
-- Provider identifiers are only unique inside their own directory.
UPDATE public.redbark_resource SET resource_id='['||to_json(payload->>'provider')::text||','||to_json(payload->>'id')::text||']'
WHERE kind='institution';

CREATE FUNCTION public.redbark_user_link_trigger() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE r public.redbark_resource;
BEGIN
    IF TG_OP='UPDATE' THEN
        IF NEW.account_id IS DISTINCT FROM OLD.account_id OR NEW."user" IS DISTINCT FROM OLD."user" THEN
            RAISE EXCEPTION 'Unlink and create a new Redbark association to change ownership' USING ERRCODE='22023';
        END IF;
        RETURN NEW;
    END IF;
    FOR r IN SELECT * FROM public.redbark_resource WHERE source_account_id=NEW.account_id ORDER BY
        CASE kind WHEN 'account' THEN 0 WHEN 'institution' THEN 1 WHEN 'account_item' THEN 2 WHEN 'category' THEN 3 ELSE 4 END LOOP
        PERFORM public.redbark_project_resource(r,NEW.id);
    END LOOP;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.redbark_user_link_trigger() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER redbark_user_link_insert AFTER INSERT ON public.user_redbark
    FOR EACH ROW EXECUTE FUNCTION public.redbark_user_link_trigger();
CREATE TRIGGER redbark_user_link_identity BEFORE UPDATE OF account_id,"user" ON public.user_redbark
    FOR EACH ROW EXECUTE FUNCTION public.redbark_user_link_trigger();

DO $$
DECLARE t text;
BEGIN
    FOREACH t IN ARRAY ARRAY['redbark_account','redbark_category','redbark_institution','redbark_account_details',
        'redbark_balance','redbark_holding','redbark_trade','redbark_transaction'] LOOP
        EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',t);
        EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC,anon,authenticated',t);
        EXECUTE format('GRANT SELECT,INSERT,UPDATE,DELETE ON public.%I TO service_role',t);
    END LOOP;
END;
$$;

ALTER VIEW public.redbark_cached_accounts RENAME TO redbark_accounts;
ALTER VIEW public.redbark_cached_transactions RENAME TO redbark_transactions;
CREATE OR REPLACE VIEW public.redbark_accounts WITH(security_invoker=true) AS
SELECT u.account_id AS source_account_id,a.id,a.payload,a.observed_at,a.changed_at,a.user_redbark_id
FROM public.redbark_account a JOIN public.user_redbark u ON u.id=a.user_redbark_id WHERE a.deleted_at IS NULL;
CREATE OR REPLACE VIEW public.redbark_transactions WITH(security_invoker=true) AS
SELECT u.account_id AS source_account_id,t.account_id,t.id,t.date,t.status,t.payload,t.observed_at,t.changed_at,t.user_redbark_id
FROM public.redbark_transaction t JOIN public.user_redbark u ON u.id=t.user_redbark_id WHERE t.deleted_at IS NULL;

COMMENT ON TABLE public.redbark_resource IS 'Internal ingestion snapshots/checkpoints; application reads use tenant-linked Redbark domain tables.';
COMMENT ON COLUMN public.redbark_institution.directory_observed_at IS 'Null when only the embedded institution identity from an account has been observed.';
COMMENT ON COLUMN public.redbark_category.parent_id IS 'Resolved same-owner parent FK; source_parent_id retains the API identifier until the parent is observed.';
COMMENT ON COLUMN public.redbark_transaction.category_id IS 'Resolved same-owner category FK; source_category_id retains the API identifier until the category is observed.';

CREATE OR REPLACE FUNCTION public.redbark_consumer(p_action text, p_owner uuid, p_data jsonb DEFAULT '{}')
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
            timezone = v_profile->>'timezone', api_version = v_profile->>'api_version', modified_at = now(),
            payload=v_profile, observed_at=now()
            WHERE account_id = v_account;
        INSERT INTO public.redbark_resource(source_account_id,kind,resource_id,payload,seen_cycle)
            VALUES(v_account,'account',v_account,v_profile,v_cycle.id)
            ON CONFLICT(source_account_id,kind,scope_id,resource_id) DO UPDATE
            SET payload=EXCLUDED.payload, seen_cycle=EXCLUDED.seen_cycle, observed_at=now(), deleted_at=NULL,
                changed_at=CASE WHEN redbark_resource.payload IS DISTINCT FROM EXCLUDED.payload THEN now() ELSE redbark_resource.changed_at END;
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
        FROM public.redbark_resource WHERE source_account_id=v_account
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
                UPDATE public.redbark_resource SET deleted_at=now()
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
            INSERT INTO public.redbark_resource(source_account_id,kind,scope_id,resource_id,payload,seen_cycle)
            VALUES(v_account,v_task.kind,v_task.scope_id,
                CASE WHEN v_task.kind='institution' THEN '['||to_json(v_item#>>'{payload,provider}')::text||','||to_json(v_item#>>'{payload,id}')::text||']' ELSE v_item->>'id' END,
                v_item->'payload',v_cycle.id)
            ON CONFLICT(source_account_id,kind,scope_id,resource_id) DO UPDATE SET payload=EXCLUDED.payload,
                seen_cycle=EXCLUDED.seen_cycle,observed_at=now(),deleted_at=NULL,
                changed_at=CASE WHEN redbark_resource.payload IS DISTINCT FROM EXCLUDED.payload THEN now() ELSE redbark_resource.changed_at END;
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
        UPDATE public.redbark_resource r SET deleted_at=now()
        WHERE r.source_account_id=v_account AND r.seen_cycle<>v_cycle.id AND r.deleted_at IS NULL
        AND EXISTS (SELECT 1 FROM public.redbark_consumer_task t WHERE t.cycle_id=v_cycle.id
            AND t.kind=r.kind AND t.scope_id=r.scope_id GROUP BY t.kind,t.scope_id
            HAVING bool_and(t.status='completed') AND bool_or(t.reconcile));
        -- A confirmed deleted parent also removes its owned children from active reads.
        UPDATE public.redbark_resource child SET deleted_at=now()
        WHERE child.source_account_id=v_account AND child.deleted_at IS NULL AND EXISTS(
            SELECT 1 FROM public.redbark_resource parent WHERE parent.source_account_id=v_account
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
