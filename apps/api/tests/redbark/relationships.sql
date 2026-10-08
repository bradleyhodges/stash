-- Requires the relational migration. Financial fixtures and lease changes roll back.
BEGIN;
SET LOCAL ROLE service_role;
DO $$
DECLARE
    owner_id uuid:=gen_random_uuid();
    cycle_id uuid;
    source_id text:='acc_relationship_'||gen_random_uuid()::text;
    local_user text:='relationships_'||gen_random_uuid()::text;
    other_user text:='relationships_other_'||gen_random_uuid()::text;
    link_id text;
    second_link text;
    profile jsonb;
BEGIN
    INSERT INTO public."User"(id,email,username) VALUES(local_user,local_user||'@example.invalid',local_user),
        (other_user,other_user||'@example.invalid',other_user);
    -- Exactly the setup contract: generated ID and no other supplied fields.
    INSERT INTO public.user_redbark("user",account_id) VALUES(local_user,source_id) RETURNING id INTO link_id;
    IF (SELECT payload IS NOT NULL FROM public.user_redbark WHERE id=link_id) THEN RAISE EXCEPTION 'New association fabricated profile'; END IF;
    IF public.redbark_consumer('acquire',owner_id)->>'acquired'<>'true' THEN RAISE EXCEPTION 'Test requires idle consumer lease'; END IF;
    profile:=jsonb_build_object('id',source_id,'object','account','plan','professional','usage',jsonb_build_object('accounts',2));
    cycle_id:=(public.redbark_consumer('enqueue',owner_id,jsonb_build_object('profile',profile,'jobs','[]'::jsonb))->>'cycle_id')::uuid;
    IF NOT EXISTS(SELECT 1 FROM public.user_redbark WHERE id=link_id AND plan='professional' AND payload#>>'{usage,accounts}'='2') THEN RAISE EXCEPTION 'Profile not hydrated'; END IF;

    INSERT INTO public.redbark_resource(source_account_id,kind,scope_id,resource_id,payload,seen_cycle) VALUES
        (source_id,'account_item','','bank','{"id":"bank","object":"account_item","provider":"fiskil","name":"Bank","category":"banking","institution":{"id":"inst","name":"Institution","logo":null}}',cycle_id),
        (source_id,'account_item','','broker','{"id":"broker","object":"account_item","provider":"snaptrade","category":"brokerage","institution":{"id":"inst","name":"Broker"}}',cycle_id),
        (source_id,'transaction','bank','txn','{"id":"txn","object":"transaction","account":"bank","category":"child","amount":{"amount":123,"currency":"AUD"},"merchant_name":"Merchant","merchant_category_code":"0742","reference":"REF-01","extended_description":"Payment details","merchant":{"website":"https://merchant.example"}}',cycle_id),
        (source_id,'category','','child','{"id":"child","object":"category","name":"Child","parent":"parent"}',cycle_id);
    IF (SELECT parent_id IS NOT NULL FROM public.redbark_category WHERE user_redbark_id=link_id AND id='child') THEN RAISE EXCEPTION 'Unknown category parent fabricated'; END IF;
    IF (SELECT category_id FROM public.redbark_transaction WHERE user_redbark_id=link_id AND id='txn') IS DISTINCT FROM 'child' THEN RAISE EXCEPTION 'Late category not linked'; END IF;
    IF NOT EXISTS(SELECT 1 FROM public.redbark_transactions WHERE user_redbark_id=link_id AND id='txn'
        AND merchant_name='Merchant' AND merchant_category_code='0742' AND reference='REF-01'
        AND extended_description='Payment details' AND payload#>>'{merchant,website}'='https://merchant.example') THEN RAISE EXCEPTION 'Merchant fields lost in projection or view'; END IF;
    UPDATE public.redbark_resource SET payload=payload||'{"merchant_name":null,"merchant_category_code":null}'::jsonb
        WHERE source_account_id=source_id AND kind='transaction' AND resource_id='txn';
    IF NOT EXISTS(SELECT 1 FROM public.redbark_transaction WHERE user_redbark_id=link_id AND id='txn'
        AND merchant_name IS NULL AND merchant_category_code IS NULL AND reference='REF-01') THEN RAISE EXCEPTION 'Merchant null update not reflected'; END IF;
    INSERT INTO public.redbark_resource(source_account_id,kind,resource_id,payload,seen_cycle) VALUES
        (source_id,'category','parent','{"id":"parent","object":"category","name":"Group","parent":null}',cycle_id),
        (source_id,'institution','["fiskil","inst"]','{"id":"inst","object":"institution","provider":"fiskil","name":"Directory name","country":"AU","available":true}',cycle_id);
    IF (SELECT parent_id FROM public.redbark_category WHERE user_redbark_id=link_id AND id='child') IS DISTINCT FROM 'parent' THEN RAISE EXCEPTION 'Late parent not linked'; END IF;
    IF (SELECT count(*) FROM public.redbark_institution WHERE user_redbark_id=link_id AND id='inst')<>2 THEN RAISE EXCEPTION 'Provider institution collision'; END IF;
    IF NOT EXISTS(SELECT 1 FROM public.redbark_account a JOIN public.redbark_institution i
        ON (a.user_redbark_id,a.provider,a.institution_id)=(i.user_redbark_id,i.provider,i.id)
        WHERE a.user_redbark_id=link_id AND a.id='bank' AND i.country='AU' AND i.directory_observed_at IS NOT NULL) THEN RAISE EXCEPTION 'Institution hydration failed'; END IF;
    UPDATE public.redbark_resource SET payload=jsonb_set(payload,'{institution,name}','"Renamed broker"')
        WHERE source_account_id=source_id AND kind='account_item' AND resource_id='broker';
    IF NOT EXISTS(SELECT 1 FROM public.redbark_institution WHERE user_redbark_id=link_id AND provider='snaptrade' AND name='Renamed broker') THEN RAISE EXCEPTION 'Embedded institution not refreshed'; END IF;
    UPDATE public.redbark_resource SET payload=jsonb_set(payload,'{institution,name}','"Embedded name"')
        WHERE source_account_id=source_id AND kind='account_item' AND resource_id='bank';
    IF NOT EXISTS(SELECT 1 FROM public.redbark_institution WHERE user_redbark_id=link_id AND provider='fiskil' AND name='Directory name' AND country='AU') THEN RAISE EXCEPTION 'Directory details downgraded'; END IF;
    INSERT INTO public.redbark_resource(source_account_id,kind,scope_id,resource_id,payload,seen_cycle) VALUES
        (source_id,'account_details','bank','bank','{"object":"account_details","account":"bank","product_name":"Savings","fees":[{"name":"Fee"}]}',cycle_id),
        (source_id,'balance','bank','bank','{"object":"balance","account":"bank","current":{"amount":123,"currency":"AUD"}}',cycle_id),
        (source_id,'holding','broker','holding','{"id":"holding","object":"holding","account":"broker","symbol":"XYZ","quantity":"1.000000000000000001","positions":[{"quantity":"1.000000000000000001"}]}',cycle_id),
        (source_id,'trade','broker','trade','{"id":"trade","object":"trade","account":"broker","symbol":"XYZ","quantity":"0.1","trade_date":"2026-10-08"}',cycle_id);
    IF NOT EXISTS(SELECT 1 FROM public.redbark_holding WHERE user_redbark_id=link_id AND quantity=1.000000000000000001) THEN RAISE EXCEPTION 'Holding precision lost'; END IF;
    IF NOT EXISTS(SELECT 1 FROM public.redbark_account_details WHERE user_redbark_id=link_id AND product_name='Savings' AND payload#>>'{fees,0,name}'='Fee') THEN RAISE EXCEPTION 'Details lost'; END IF;
    BEGIN
        INSERT INTO public.redbark_resource(source_account_id,kind,scope_id,resource_id,payload,seen_cycle)
        VALUES(source_id,'trade','unknown','orphan','{"account":"unknown"}',cycle_id);
        RAISE EXCEPTION 'Orphan ingestion accepted';
    EXCEPTION WHEN foreign_key_violation THEN NULL; END;
    IF EXISTS(SELECT 1 FROM public.redbark_resource WHERE source_account_id=source_id AND resource_id='orphan') THEN RAISE EXCEPTION 'Failed projection partially committed'; END IF;

    -- A second authorized local association hydrates existing snapshots automatically.
    INSERT INTO public.user_redbark("user",account_id) VALUES(other_user,source_id) RETURNING id INTO second_link;
    IF (SELECT count(*) FROM public.redbark_account WHERE user_redbark_id=second_link)<>2
        OR NOT EXISTS(SELECT 1 FROM public.redbark_trade WHERE user_redbark_id=second_link AND id='trade') THEN RAISE EXCEPTION 'New link not hydrated'; END IF;
    BEGIN
        INSERT INTO public.redbark_trade(user_redbark_id,account_id,id,payload,observed_at,changed_at)
        VALUES(second_link,'unknown_other_owner','bad','{}',now(),now());
        RAISE EXCEPTION 'Orphan account relationship accepted';
    EXCEPTION WHEN foreign_key_violation THEN NULL; END;
    BEGIN
        UPDATE public.redbark_account SET "user"=other_user WHERE user_redbark_id=link_id;
        RAISE EXCEPTION 'Cross-owner account accepted';
    EXCEPTION WHEN foreign_key_violation THEN NULL; END;
    BEGIN
        UPDATE public.user_redbark SET account_id='another_source' WHERE id=link_id;
        RAISE EXCEPTION 'Ownership reassignment accepted';
    EXCEPTION WHEN SQLSTATE '22023' THEN NULL; END;
    UPDATE public.redbark_resource SET deleted_at=now() WHERE source_account_id=source_id AND kind='holding';
    IF EXISTS(SELECT 1 FROM public.redbark_holding WHERE user_redbark_id IN (link_id,second_link) AND deleted_at IS NULL) THEN RAISE EXCEPTION 'Tombstone not propagated'; END IF;
    UPDATE public.redbark_resource SET deleted_at=NULL WHERE source_account_id=source_id AND kind='holding';
    IF (SELECT count(*) FROM public.redbark_holding WHERE user_redbark_id IN (link_id,second_link) AND deleted_at IS NULL)<>2 THEN RAISE EXCEPTION 'Restore not propagated'; END IF;
    DELETE FROM public.user_redbark WHERE id=second_link;
    IF EXISTS(SELECT 1 FROM public.redbark_account WHERE user_redbark_id=second_link)
        OR EXISTS(SELECT 1 FROM public.redbark_trade WHERE user_redbark_id=second_link)
        OR EXISTS(SELECT 1 FROM public.redbark_category WHERE user_redbark_id=second_link) THEN RAISE EXCEPTION 'Unlink did not cascade'; END IF;
    IF NOT EXISTS(SELECT 1 FROM public.redbark_trade WHERE user_redbark_id=link_id) THEN RAISE EXCEPTION 'Unlink affected other owner'; END IF;
    PERFORM public.redbark_consumer('release',owner_id);
END;
$$;
RESET ROLE;
DO $$
DECLARE t text;
BEGIN
    FOREACH t IN ARRAY ARRAY['redbark_resource','redbark_account','redbark_category','redbark_institution','redbark_account_details','redbark_balance','redbark_holding','redbark_trade','redbark_transaction'] LOOP
        IF has_table_privilege('anon','public.'||t,'select') OR has_table_privilege('authenticated','public.'||t,'select') THEN RAISE EXCEPTION 'Public privilege leak: %',t; END IF;
        IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid=('public.'||t)::regclass) THEN RAISE EXCEPTION 'RLS missing: %',t; END IF;
    END LOOP;
    IF to_regclass('public.redbark_cached_accounts') IS NOT NULL OR to_regclass('public.redbark_cached_transactions') IS NOT NULL OR to_regclass('public.redbark_cache_resource') IS NOT NULL THEN RAISE EXCEPTION 'Obsolete table/view names remain'; END IF;
END;
$$;
ROLLBACK;
SELECT 'relational assertions passed; fixtures rolled back' AS result;
