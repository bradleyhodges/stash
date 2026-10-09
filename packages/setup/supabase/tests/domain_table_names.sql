-- Run after 20261009110000_domain_table_names.sql. Synthetic rows always roll back.
begin;
set local role service_role;
do $$
declare
    item record;
    relation_oid oid;
    signature text;
    definition text;
    owner_id text := 'domain-name-test-' || gen_random_uuid();
    other_owner text := 'domain-name-test-' || gen_random_uuid();
    v_asset_id text;
    debt_id text;
    result jsonb;
    trade_command jsonb;
    holding_id text;
    rejected boolean;
    state jsonb;
    today date := (now() at time zone 'Australia/Perth')::date;
begin
    for item in select * from (values
        ('wealth_other_asset','other_asset'),
        ('wealth_valuation','asset_valuation'),
        ('wealth_liability_payment','liability_payment'),
        ('wealth_budget','budget'),
        ('wealth_holding','holding'),
        ('wealth_trade','trade'),
        ('wealth_dividend','dividend'),
        ('wealth_super_account','super_account'),
        ('wealth_super_contribution','super_contribution')
    ) as names(old_name,new_name) loop
        if to_regclass('public.' || item.old_name) is not null then
            raise exception 'FAIL old domain table still exists: %', item.old_name;
        end if;
        relation_oid := to_regclass('public.' || item.new_name);
        if relation_oid is null or not exists(select 1 from pg_class where oid=relation_oid and relkind='r' and relrowsecurity) then
            raise exception 'FAIL renamed table or RLS missing: %', item.new_name;
        end if;
        if has_table_privilege('anon',relation_oid,'SELECT,INSERT,UPDATE,DELETE') or has_table_privilege('authenticated',relation_oid,'SELECT,INSERT,UPDATE,DELETE') or exists(select 1 from unnest(array['SELECT','INSERT','UPDATE','DELETE']) permission where not has_table_privilege('service_role',relation_oid,permission)) then
            raise exception 'FAIL renamed table privileges: %', item.new_name;
        end if;
        if exists(select 1 from pg_constraint where conrelid=relation_oid and conname like 'wealth\_%' escape '\') or exists(select 1 from pg_index i join pg_class c on c.oid=i.indexrelid where i.indrelid=relation_oid and c.relname like 'wealth\_%' escape '\') then
            raise exception 'FAIL domain constraint/index prefix remains: %', item.new_name;
        end if;
    end loop;

    for item in select * from (values
        ('wealth_asset_dto','asset_dto'),('wealth_liability_dto','liability_dto'),
        ('wealth_account_dto','bank_account_dto'),('wealth_budget_dto','budget_dto'),
        ('wealth_holding_dto','holding_dto'),('wealth_trade_dto','trade_dto'),
        ('wealth_dividend_dto','dividend_dto'),('wealth_super_account_dto','super_account_dto'),
        ('wealth_super_contribution_dto','super_contribution_dto'),
        ('wealth_payment_dto','liability_payment_dto'),('wealth_valuation_dto','asset_valuation_dto')
    ) as names(old_name,new_name) loop
        if to_regclass('public.' || item.old_name) is not null then raise exception 'FAIL old domain view: %', item.old_name; end if;
        relation_oid := to_regclass('public.' || item.new_name);
        if relation_oid is null or not exists(select 1 from pg_class where oid=relation_oid and relkind='v' and coalesce(reloptions @> array['security_invoker=true'],false)) then raise exception 'FAIL renamed invoker view: %', item.new_name; end if;
        if has_table_privilege('anon',relation_oid,'SELECT') or has_table_privilege('authenticated',relation_oid,'SELECT') or not has_table_privilege('service_role',relation_oid,'SELECT') then raise exception 'FAIL renamed view privileges: %', item.new_name; end if;
    end loop;

    foreach signature in array array[
        'public.stash_decide_recurring(text,text,text,text,text,numeric,text,text,date)',
        'public.wealth_capture_daily_snapshots(integer)',
        'public.wealth_command(text,jsonb)',
        'public.wealth_save_liability(text,jsonb,text)',
        'public.wealth_state(text,integer,integer)',
        'public.wealth_summary(text)',
        'public.wealth_validate_links()'
    ] loop
        if to_regprocedure(signature) is null then raise exception 'FAIL public RPC identity missing: %', signature; end if;
        definition := pg_get_functiondef(to_regprocedure(signature));
        if definition ~ '\m(wealth_other_asset|wealth_valuation|wealth_liability_payment|wealth_budget|wealth_holding|wealth_trade|wealth_dividend|wealth_super_account|wealth_super_contribution|wealth_asset_dto|wealth_liability_dto|wealth_account_dto|wealth_budget_dto|wealth_holding_dto|wealth_trade_dto|wealth_dividend_dto|wealth_super_account_dto|wealth_super_contribution_dto|wealth_payment_dto|wealth_valuation_dto)\M' then raise exception 'FAIL old stored relation reference: %', signature; end if;
        if has_function_privilege('anon',signature,'EXECUTE') or has_function_privilege('authenticated',signature,'EXECUTE') or not has_function_privilege('service_role',signature,'EXECUTE') then raise exception 'FAIL RPC privileges: %', signature; end if;
    end loop;
    if not exists(select 1 from pg_constraint where conrelid='public.recurring_decision'::regclass and confrelid='public.budget'::regclass and contype='f') or not exists(select 1 from pg_constraint where conrelid='public.trade'::regclass and confrelid='public.holding'::regclass and contype='f') then raise exception 'FAIL dependent foreign keys'; end if;
    if to_regclass('public.liability_payment_chronology') is null or to_regclass('public.super_contribution_chronology') is null then raise exception 'FAIL renamed chronology indexes'; end if;
    if to_regclass('public.wealth_goal') is null or to_regclass('public.wealth_planning') is null or to_regclass('public.wealth_snapshot') is null or to_regclass('public.wealth_request') is null or to_regclass('public.wealth_snapshot_job') is null then raise exception 'FAIL cross-portfolio tables changed'; end if;

    insert into public."User"(id,email,username) values(owner_id,owner_id||'@invalid.test',owner_id),(other_owner,other_owner||'@invalid.test',other_owner);
    result := public.wealth_command(owner_id,jsonb_build_object('action','asset.create','requestId',gen_random_uuid(),'asset',jsonb_build_object('kind','other','name','Renamed asset','currency','AUD','purchaseValue',100,'currentValue',125,'valuationDate',today,'isPrimaryResidence',false),'finance',jsonb_build_object('mode','new','liability',jsonb_build_object('name','Renamed debt','type','personal','currency','AUD','startBalance',50,'currentBalance',50,'interestRate',0,'minimumPayment',0,'frequency','month','linkedAccountId',null,'balanceSource','manual'))));
    v_asset_id := result->>'id';
    select linked_liability into debt_id from public.other_asset where id=v_asset_id and "user"=owner_id;
    if debt_id is null then raise exception 'FAIL renamed inline finance'; end if;
    perform public.wealth_command(owner_id,jsonb_build_object('action','liability.payment','requestId',gen_random_uuid(),'id',debt_id,'principal',10,'interest',1,'fees',0,'date',today));
    if not exists(select 1 from public.liability_payment where "user"=owner_id and liability_id=debt_id and principal=10) or not exists(select 1 from public.asset_valuation where "user"=owner_id and asset_id=v_asset_id and value=125) then raise exception 'FAIL renamed ledgers'; end if;
    state := public.wealth_state(owner_id);
    if jsonb_array_length(state->'assets')<>1 or (state->'summary'->>'assets')::numeric<>125 or (state->'summary'->>'liabilities')::numeric<>40 then raise exception 'FAIL renamed state/summary'; end if;
    perform public.stash_decide_recurring(owner_id,'rename-pattern','accepted','Renamed bill','expense',25,'AUD','month',today);
    if (select count(*) from public.budget where "user"=owner_id)<>1 then raise exception 'FAIL renamed automation budget'; end if;
    trade_command := jsonb_build_object('action','investment.trade','requestId',gen_random_uuid(),'symbol','RENAME','name','Rename test','type','etf','currency','AUD','side','buy','units',2.5,'price',10,'fees',1,'date',today);
    perform public.wealth_command(owner_id,trade_command);
    select h.id into holding_id from public.holding h where h."user"=owner_id and h.symbol='RENAME';
    perform public.wealth_command(owner_id,trade_command||jsonb_build_object('requestId',gen_random_uuid(),'holdingId',holding_id,'side','sell','units',0.5));
    if not exists(select 1 from public.holding h where h.id=holding_id and h."user"=owner_id and h.units=2) or (select count(*) from public.trade where "user"=owner_id)<>2 then raise exception 'FAIL renamed holding buy/sell'; end if;
    rejected := false;
    begin perform public.wealth_command(other_owner,trade_command||jsonb_build_object('requestId',gen_random_uuid(),'holdingId',holding_id,'side','sell','units',1)); exception when sqlstate 'P0001' then rejected := true; end;
    if not rejected or (select h.units from public.holding h where h.id=holding_id)<>2 or exists(select 1 from public.trade where "user"=other_owner) then raise exception 'FAIL renamed holding ownership'; end if;
end $$;
rollback;
