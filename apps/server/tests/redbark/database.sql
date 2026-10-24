-- Run against the migrated database. All fixture changes roll back.
BEGIN;
SET LOCAL ROLE service_role;
DO $$
DECLARE
    owner_id uuid := gen_random_uuid();
    other_id uuid := gen_random_uuid();
    account_id text := 'acc_consumer_test_'||gen_random_uuid()::text;
    user_id text := 'consumer_test_'||gen_random_uuid()::text;
    result jsonb;
    cycle_id uuid;
    task_id uuid;
    profile jsonb;
    jobs jsonb;
BEGIN
    INSERT INTO public."User"(id,email,username) VALUES(user_id,user_id||'@example.invalid',user_id);
    INSERT INTO public.user_redbark(id,"user",account_id) VALUES(user_id,user_id,account_id);
    profile:=jsonb_build_object('id',account_id,'object','account','plan','test','api_version','2026-10-01.wattle');
    jobs:='[{"key":"transactions","operation":"list_transactions","input":{"query":{"account":"acct_test"}},"kind":"transaction","scope":"acct_test","reconcile":true,"priority":10}]';
    result:=public.redbark_consumer('acquire',owner_id);
    IF result->>'acquired'<>'true' THEN RAISE EXCEPTION 'Test requires idle consumer lease'; END IF;
    IF public.redbark_consumer('acquire',other_id)->>'acquired'<>'false' THEN RAISE EXCEPTION 'Concurrent lease acquired'; END IF;
    result:=public.redbark_consumer('enqueue',owner_id,jsonb_build_object('profile',profile,'jobs',jobs));
    cycle_id:=(result->>'cycle_id')::uuid;
    IF public.redbark_consumer('enqueue',owner_id,jsonb_build_object('profile',profile,'jobs',jobs))->>'resumed'<>'true' THEN RAISE EXCEPTION 'Cycle not resumed'; END IF;
    result:=public.redbark_consumer('next',owner_id,jsonb_build_object('account',account_id));
    task_id:=(result#>>'{task,id}')::uuid;
    INSERT INTO public.redbark_resource(source_account_id,kind,resource_id,payload,seen_cycle)
        VALUES(account_id,'account_item','acct_test','{"id":"acct_test","object":"account_item"}',cycle_id),
              (account_id,'account_item','acct_other','{"id":"acct_other","object":"account_item"}',cycle_id);
    INSERT INTO public.redbark_resource(source_account_id,kind,scope_id,resource_id,payload,seen_cycle)
        VALUES(account_id,'transaction','acct_test','gone','{"account":"acct_test"}',gen_random_uuid()),
              (account_id,'transaction','acct_other','must_survive','{"account":"acct_other"}',gen_random_uuid());
    PERFORM public.redbark_consumer('commit',owner_id,jsonb_build_object('account',account_id,'task_id',task_id,'revision',0,
        'records','[{"id":"txn_new","payload":{"object":"transaction","account":"acct_test","amount":{"amount":100}}}]'::jsonb,
        'children','[]'::jsonb,'state','{"page":"opaque"}'::jsonb,'complete',false));
    BEGIN
        PERFORM public.redbark_consumer('commit',owner_id,jsonb_build_object('account',account_id,'task_id',task_id,'revision',0));
        RAISE EXCEPTION 'Stale revision accepted';
    EXCEPTION WHEN SQLSTATE '55000' THEN NULL; END;
    IF public.redbark_consumer('finish',owner_id,jsonb_build_object('account',account_id))->>'status'<>'pending' THEN RAISE EXCEPTION 'Incomplete scan finalized'; END IF;
    IF EXISTS(SELECT 1 FROM public.redbark_resource WHERE source_account_id=account_id AND deleted_at IS NOT NULL) THEN RAISE EXCEPTION 'Premature deletion'; END IF;
    PERFORM public.redbark_consumer('commit',owner_id,jsonb_build_object('account',account_id,'task_id',task_id,'revision',1,
        'records','[{"id":"txn_new","payload":{"object":"transaction","account":"acct_test","amount":{"amount":200}}}]'::jsonb,
        'children','[]'::jsonb,'state','{}'::jsonb,'complete',true));
    IF public.redbark_consumer('finish',owner_id,jsonb_build_object('account',account_id))->>'status'<>'succeeded' THEN RAISE EXCEPTION 'Complete scan failed'; END IF;
    IF NOT EXISTS(SELECT 1 FROM public.redbark_resource WHERE source_account_id=account_id AND resource_id='gone' AND deleted_at IS NOT NULL) THEN RAISE EXCEPTION 'Missing row not tombstoned'; END IF;
    IF NOT EXISTS(SELECT 1 FROM public.redbark_resource WHERE source_account_id=account_id AND resource_id='txn_new' AND payload#>>'{amount,amount}'='200' AND deleted_at IS NULL) THEN RAISE EXCEPTION 'Upsert failed'; END IF;
    IF NOT EXISTS(SELECT 1 FROM public.redbark_resource WHERE source_account_id=account_id AND resource_id='must_survive' AND deleted_at IS NULL) THEN RAISE EXCEPTION 'Other scope affected'; END IF;
    IF public.redbark_consumer('enqueue',owner_id,jsonb_build_object('profile',profile,'jobs',jobs))->>'already_scheduled'<>'true' THEN RAISE EXCEPTION 'Duplicate hourly cycle'; END IF;
    UPDATE public.redbark_consumer_cycle SET scheduled_hour=scheduled_hour-interval '2 hours' WHERE id=cycle_id;
    PERFORM public.redbark_consumer('enqueue',owner_id,jsonb_build_object('profile',profile,'jobs',jobs));
    result:=public.redbark_consumer('next',owner_id,jsonb_build_object('account',account_id));
    task_id:=(result#>>'{task,id}')::uuid;
    PERFORM public.redbark_consumer('fail',owner_id,jsonb_build_object('account',account_id,'task_id',task_id,'revision',0,'skip',true,'retry',false,'code','scope_unavailable','delay_seconds',1));
    IF public.redbark_consumer('finish',owner_id,jsonb_build_object('account',account_id))->>'status'<>'partial' THEN RAISE EXCEPTION 'Skipped scope not reported'; END IF;
    IF NOT EXISTS(SELECT 1 FROM public.redbark_resource WHERE source_account_id=account_id AND resource_id='txn_new' AND deleted_at IS NULL) THEN RAISE EXCEPTION 'Skipped scope deleted'; END IF;
    UPDATE public.redbark_consumer_lease SET expires_at=now()-interval '1 second' WHERE owner=owner_id;
    IF public.redbark_consumer('acquire',other_id)->>'acquired'<>'true' THEN RAISE EXCEPTION 'Expired lease not recovered'; END IF;
    BEGIN
        PERFORM public.redbark_consumer('release',owner_id);
        RAISE EXCEPTION 'Stale owner accepted';
    EXCEPTION WHEN SQLSTATE '55000' THEN NULL; END;
    PERFORM public.redbark_consumer('release',other_id);
END;
$$;
RESET ROLE;
DO $$
BEGIN
    IF has_function_privilege('anon','public.redbark_consumer(text,uuid,jsonb)','execute')
        OR has_function_privilege('authenticated','public.redbark_consumer(text,uuid,jsonb)','execute') THEN RAISE EXCEPTION 'Public RPC privilege leak'; END IF;
    IF has_table_privilege('anon','public.redbark_resource','select')
        OR has_table_privilege('authenticated','public.redbark_resource','select') THEN RAISE EXCEPTION 'Public cache privilege leak'; END IF;
    IF EXISTS(SELECT 1 FROM pg_class WHERE oid IN ('public.redbark_resource'::regclass,'public.redbark_consumer_task'::regclass,'public.redbark_consumer_cycle'::regclass,'public.redbark_consumer_lease'::regclass) AND NOT relrowsecurity) THEN RAISE EXCEPTION 'RLS missing'; END IF;
END;
$$;
ROLLBACK;
SELECT 'consumer database assertions passed; fixtures rolled back' AS result;
