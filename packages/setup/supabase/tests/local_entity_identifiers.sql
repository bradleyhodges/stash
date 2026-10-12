-- Run with psql -v ON_ERROR_STOP=1 against a disposable, pre-migration schema.
-- Fixtures and migration both roll back. Never run this on a shared database.
begin;
do $$ begin
 if inet_server_addr() not in ('127.0.0.1'::inet,'::1'::inet) then raise exception 'Use a disposable local database'; end if;
end $$;
create temporary table fixture_ids(name text primary key,id text) on commit drop;
do $$
#variable_conflict use_variable
declare link text; merchant_id uuid; budget_id text; debt_id text; employer_id text; employment_id text; property_id text; stripe_id uuid; device_id uuid; cycle uuid:=gen_random_uuid(); begin
 insert into public."User"(id,email,username) values('identifier-owner-a','identifier-a@example.invalid','identifier-owner-a'),('identifier-owner-b','identifier-b@example.invalid','identifier-owner-b');
 insert into public.user_redbark("user",account_id) values('identifier-owner-a','remote-source') returning id into link;
 insert into fixture_ids values('link',link);
 insert into public.redbark_resource(source_account_id,kind,resource_id,payload,seen_cycle) values
 ('remote-source','account_item','remote-account','{"id":"remote-account","name":"Bank name","provider":"akahu","currency":"AUD","connection":"remote-connection","livemode":true,"institution":{"id":"remote-bank","name":"Bank","logo":"https://example.invalid/bank.png"}}',cycle),
 ('remote-source','account_item','remote-account-two','{"id":"remote-account-two","name":"Second bank","provider":"akahu","currency":"AUD","livemode":true,"institution":{"id":"remote-bank","name":"Bank"}}',cycle),
 ('remote-source','category','remote-child','{"id":"remote-child","name":"Salary","parent":"remote-parent","icon":"coins","tabler_icon":"coins","color":"#123456"}',cycle),
 ('remote-source','category','remote-parent','{"id":"remote-parent","name":"Income","parent":null}',cycle);
 insert into public.redbark_resource(source_account_id,kind,scope_id,resource_id,payload,seen_cycle) values
 ('remote-source','balance','remote-account','balance','{"account":"remote-account","currency":"AUD","current":{"amount":"12345"}}',cycle),
 ('remote-source','account_details','remote-account','details','{"account":"remote-account","product_name":"Test product"}',cycle),
 ('remote-source','transaction','remote-account','remote-txn','{"id":"remote-txn","account":"remote-account","category":"remote-child","date":"2026-10-01","status":"posted","description":"Fixture employer","merchant_name":"Fixture merchant","amount":{"amount":"50000","currency":"AUD"}}',cycle),
 ('remote-source','transaction','remote-account-two','remote-txn','{"id":"remote-txn","account":"remote-account-two","date":"2026-10-01","status":"posted","description":"Other fixture","amount":{"amount":"-2000","currency":"AUD"}}',cycle),
 ('remote-source','holding','remote-account','remote-holding','{"id":"remote-holding","account":"remote-account","instrument_id":"remote-instrument","quantity":"1"}',cycle),
 ('remote-source','trade','remote-account','remote-trade','{"id":"remote-trade","account":"remote-account","quantity":"1"}',cycle);
 update public.redbark_account set nickname='Everyday' where id='remote-account';
 update public.redbark_category set tabler_icon='coins' where id='remote-child';
 select t.merchant_id into merchant_id from public.redbark_transaction t where user_redbark_id=link and account_id='remote-account';
 insert into fixture_ids values('merchant',merchant_id::text);
 insert into public.merchant_logo(merchant_id,content,content_type,sha256,domain,expires_at) values(merchant_id,'\x0102030405060708090a0b0c','image/png',repeat('a',64),'example.invalid',now()+interval '1 year');
 insert into public.transaction_annotation("user",user_redbark_id,account_id,transaction_id,category,note,is_transfer) values('identifier-owner-a',link,'remote-account','remote-txn','Salary','Keep this note',false);
 insert into public.budget(id,"user",name,direction,amount,frequency,next_due) values('legacy-budget','identifier-owner-a','Fixture budget','expense',100,'month','2026-11-01') returning id into budget_id;
 insert into public.liability("user",name,type,start_balance,linked_account,currency) values('identifier-owner-a','Fixture loan','loan',1000,'remote-account','AUD') returning id into debt_id;
 insert into public.property("user",name,purchase_value,current_value,loan1_linked_liability) values('identifier-owner-a','Fixture property',1,2,debt_id) returning id into property_id;
 insert into public.employer("user",legal_name) values('identifier-owner-a','Fixture employer') returning id into employer_id;
 insert into public.employment("user",employer,type,status,start_date,pay_frequency,pay_currency,linked_pay_account) values('identifier-owner-a',employer_id,'full','employed','2026-01-01','2w','AUD','remote-account') returning id into employment_id;
 insert into public.rental_income("user",name,property_id,amount,currency,frequency,start_date,next_due,linked_account) values('identifier-owner-a','Fixture rent',property_id,100,'AUD','month','2026-01-01','2026-11-01','remote-account');
 insert into public.income_assignment("user",provider,connection_id,account_id,transaction_id,target_type,target_id) values('identifier-owner-a','bank',link,'remote-account','remote-txn','employment',employment_id);
 insert into public.budget_assignment("user",source_key,category,account_id,funding_source_key) values('identifier-owner-a','budget:'||budget_id,'Salary','remote-account','employment:'||employment_id);
 insert into public.budget_allocation("user",name,preset,mode,amount,account_id) values('identifier-owner-a','Fixture allocation','custom','fixed',10,'remote-account');
 insert into public.budget_matching_rule(id,"user",source_key,name,currency,conditions,seed_transactions) values(gen_random_uuid(),'identifier-owner-a','budget:'||budget_id,'Fixture match','AUD',jsonb_build_object('merchantId',merchant_id),jsonb_build_array(jsonb_build_object('connectionId',link,'accountId','remote-account','transactionId','remote-txn')));
 insert into public.transaction_rule("user",name,pattern,category,direction,is_transfer) values('identifier-owner-a','Fixture rule','Fixture','Salary','any',false);
 stripe_id:=public.stripe_connect('identifier-owner-a','acct_fixture','Fixture Stripe',true,'stash:v1:fixture');
 insert into public.stripe_connection("user",account_id,name,livemode) values('identifier-owner-a','acct_fixture','Fixture Stripe test',false);
 insert into fixture_ids values('stripe',stripe_id::text);
 insert into public.stripe_transaction(connection_id,"user",id,date,amount,fee,net,currency,status,type,reporting_category,description,metadata) values(stripe_id,'identifier-owner-a','txn_fixture',now(),1000,100,900,'AUD','available','charge','charge','Fixture receipt','{}');
 insert into public.income_assignment("user",provider,connection_id,transaction_id,target_type,target_id) values('identifier-owner-a','stripe',stripe_id::text,'txn_fixture','employment',employment_id);
 insert into public.income_rule("user",name,provider,field,match,pattern,account_id,target_type,target_id) values('identifier-owner-a','All fixture modes','stripe','description','contains','Fixture','acct_fixture','employment',employment_id);
 insert into public.push_subscription("user",endpoint_hash,subscription,label) values('identifier-owner-a','fixture-hash','fixture-encrypted','Fixture device') returning id into device_id;
 insert into public.notification_delivery("user",channel,event,dedupe_key,device_id,payload) values('identifier-owner-a','push','test','fixture',device_id,'{}');
 insert into public.application_audit(actor,action) values('identifier-owner-a','fixture');
 -- Stored retries must use the same scoped identity as their original command.
 insert into public.income_request("user",request_id,command,result) values('identifier-owner-a',gen_random_uuid(),jsonb_build_object('action','receipt.assign','source',jsonb_build_object('provider','bank','connectionId',link,'accountId','remote-account','transactionId','remote-txn')),jsonb_build_object('success',true,'id','remote-txn'));
 insert into public.wealth_request("user",request_id,command,result) values('identifier-owner-a',gen_random_uuid(),'{"action":"budget.assignment","sourceKey":"budget:legacy-budget","itemOrder":["budget:legacy-budget"]}','{"success":true,"id":"budget:legacy-budget"}');
 -- Exact JSON.stringify serialization from detectRecurring; keys use raw IDs.
 insert into public.recurring_decision("user",group_key,decision,budget_id) values('identifier-owner-a',encode(extensions.digest('['||to_json(link)::text||',"remote-account","AUD",true,'||to_json(merchant_id::text)::text||']','sha256'),'hex'),'accepted',budget_id);
end $$;

\ir ../migrations/20261012090009_local_entity_identifiers.sql

do $$
#variable_conflict use_variable
declare account_id text; second_account text; txn_id text; stripe_id text; stripe_txn text; merchant_id text; link text; replay public.redbark_resource; token uuid:=gen_random_uuid(); row_data jsonb; entity record; invalid bigint; begin
 select id into link from public.user_redbark where remote_id='remote-source';
 select id into account_id from public.redbark_account where remote_id='remote-account';
 select id into second_account from public.redbark_account where remote_id='remote-account-two';
 select t.id,t.merchant_id into txn_id,merchant_id from public.redbark_transaction t where t.account_id=account_id and remote_id='remote-txn';
 if link<>(select id from fixture_ids where name='link') then raise exception 'Native ULID changed'; end if;
 if account_id is null or account_id=second_account or (select count(distinct id) from public.redbark_transaction where remote_id='remote-txn')<>2 then raise exception 'Scoped transaction identities collided'; end if;
 if not exists(select 1 from public.redbark_account a join public.redbark_institution i on i.id=a.institution_id where a.id=account_id and a.nickname='Everyday' and a.remote_connection_id='remote-connection' and i.remote_id='remote-bank') then raise exception 'Account metadata or institution relationship lost'; end if;
 if not exists(select 1 from public.redbark_transaction t join public.redbark_category c on c.id=t.category_id join public.redbark_category p on p.id=c.parent_id where t.id=txn_id and c.remote_id='remote-child' and p.remote_id='remote-parent' and c.tabler_icon='coins') then raise exception 'Category tree or icon lost: %, %, %',txn_id,(select jsonb_agg(to_jsonb(c)) from public.redbark_category c),(select jsonb_agg(jsonb_build_object('id',t.id,'category',t.category_id)) from public.redbark_transaction t); end if;
 if not exists(select 1 from public.transaction_annotation where transaction_id=txn_id and transaction_annotation.account_id=account_id and note='Keep this note') then raise exception 'Annotation link lost'; end if;
 if not exists(select 1 from public.merchant_logo where merchant_logo.merchant_id=merchant_id and content='\x0102030405060708090a0b0c') then raise exception 'Merchant logo lost'; end if;
 if not exists(select 1 from public.budget_matching_rule where conditions->>'merchantId'=merchant_id and seed_transactions->0->>'transactionId'=txn_id and seed_transactions->0->>'accountId'=account_id) then raise exception 'Saved matching conditions lost'; end if;
 if not exists(select 1 from public.income_assignment where provider='bank' and transaction_id=txn_id and income_assignment.account_id=account_id) then raise exception 'Income bank assignment lost'; end if;
 if not exists(select 1 from public.income_request where command->'source'->>'accountId'=account_id and command->'source'->>'transactionId'=txn_id and result->>'id'=txn_id) then raise exception 'Scoped receipt retry identity lost'; end if;
 if not exists(select 1 from public.wealth_request r join public.budget b on b."user"=r."user" where r.command->>'sourceKey'='budget:'||b.id and r.command->'itemOrder'->>0='budget:'||b.id and r.result->>'id'='budget:'||b.id) then raise exception 'Cached source keys lost'; end if;
 if not exists(select 1 from public.recurring_decision where group_key=encode(extensions.digest('['||to_json(link)::text||','||to_json(account_id)::text||',"AUD",true,'||to_json(merchant_id)::text||']','sha256'),'hex') and decision='accepted' and budget_id=(select id from public.budget where name='Fixture budget')) then raise exception 'Recurring decision hash or budget relationship lost'; end if;
 if not exists(select 1 from public.employment where linked_pay_account=account_id) or not exists(select 1 from public.liability where linked_account=account_id) or not exists(select 1 from public.rental_income where linked_account=account_id) or not exists(select 1 from public.budget_allocation where budget_allocation.account_id=account_id) or not exists(select 1 from public.budget_assignment where budget_assignment.account_id=account_id) then raise exception 'Account foreign keys lost'; end if;
 if not exists(select 1 from public.notification_delivery d join public.push_subscription s on s.id=d.device_id where d.dedupe_key='fixture') then raise exception 'Notification device link lost'; end if;
 if (select count(*) from public.income_rule r join public.stripe_connection c on c.id=r.connection_id and c.id=r.account_id where r.name='All fixture modes' and c.remote_id='acct_fixture')<>2 then raise exception 'Stripe wildcard scope narrowed'; end if;
 select id into stripe_id from public.stripe_connection where remote_id='acct_fixture' and livemode;
 select id into stripe_txn from public.stripe_transaction where connection_id=stripe_id and remote_id='txn_fixture';
 if not exists(select 1 from public.income_assignment where provider='stripe' and connection_id=stripe_id and transaction_id=stripe_txn) then raise exception 'Stripe assignment link lost'; end if;
 -- Replaying every provider record preserves local IDs and user edits.
 for replay in select * from public.redbark_resource order by case kind when 'account_item' then 0 when 'category' then 1 else 2 end loop perform public.redbark_project_resource(replay); end loop;
 if (select id from public.redbark_account where remote_id='remote-account')<>account_id or (select id from public.redbark_transaction t where t.account_id=account_id and remote_id='remote-txn')<>txn_id or (select nickname from public.redbark_account where id=account_id)<>'Everyday' then raise exception 'Provider replay replaced local identity or nickname'; end if;
 -- The same provider source linked by another user must receive distinct local IDs.
 insert into public.user_redbark("user",remote_id) values('identifier-owner-b','remote-source');
 if (select count(distinct id) from public.redbark_account where remote_id='remote-account')<>2 then raise exception 'Second owner hydration failed'; end if;
 update public.stripe_connection set lease_token=token,lease_until=now()+interval '2 minutes' where id=stripe_id;
 row_data:='{"id":"txn_fixture","date":"2026-10-01T00:00:00Z","amount":1000,"fee":100,"net":900,"currency":"AUD","status":"available","type":"charge","reporting_category":"charge","description":"Fixture replay","metadata":{}}';
 perform public.stripe_cache_rows(stripe_id,token,jsonb_build_array(row_data));
 if (select id from public.stripe_transaction where connection_id=stripe_id and remote_id='txn_fixture')<>stripe_txn then raise exception 'Stripe replay replaced local identity'; end if;
 if has_table_privilege('anon','public.stripe_transaction','select') or has_function_privilege('authenticated','public.stripe_cache_rows(text,uuid,jsonb,boolean)','execute') then raise exception 'Migration widened grants'; end if;
 for entity in select name from identifier_entities union all select unnest(array['redbark_balance','redbark_account_details','transaction_annotation','income_assignment','budget_assignment','recurring_decision']) loop
  execute format('select count(*) from public.%I where id !~ ''^[0-7][0-9A-HJKMNP-TV-Z]{25}$''',entity.name) into invalid;
  if invalid<>0 then raise exception 'Invalid ULID in %',entity.name; end if;
 end loop;
end $$;
rollback;
