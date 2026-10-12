-- Database identities belong to Stash. Provider identities are retained separately
-- and remain the conflict keys for ingestion; replay must never replace a local ID.
-- This migration is atomic: the ledger lock fences projection while relationships
-- and stored selections move to the new keys.
set local lock_timeout = '15s';
set local statement_timeout = '0';
lock table public.redbark_resource, public.redbark_consumer_lease in access exclusive mode;

create temporary table identifier_entities (name text primary key, provider boolean not null default false) on commit drop;
insert into identifier_entities(name,provider) values
 ('redbark_account',true),('redbark_category',true),('redbark_institution',true),
 ('redbark_holding',true),('redbark_trade',true),('redbark_transaction',true),('stripe_transaction',true),
 ('user_redbark',false),('stripe_connection',false),('merchant',false),('transaction_rule',false),
 ('budget_allocation',false),('budget_matching_rule',false),('push_subscription',false),
 ('application_audit',false),('notification_delivery',false),('asset_valuation',false),
 ('budget',false),('dividend',false),('employer',false),('employment',false),('holding',false),
 ('income_rule',false),('liability',false),('liability_payment',false),('other_asset',false),
 ('property',false),('rental_income',false),('super_account',false),('super_contribution',false),
 ('trade',false),('vehicle',false),('wealth_goal',false),('wealth_snapshot',false);

do $$ declare entity record; begin
 for entity in select name from identifier_entities order by name loop
  execute format('lock table public.%I in access exclusive mode',entity.name);
 end loop;
end $$;

create temporary table identifier_map (
 entity text not null, old_id text not null, new_id text not null,
 owner_id text, old_key jsonb not null
) on commit drop;
do $$ declare entity record; begin
 for entity in select * from identifier_entities loop
  execute format('insert into identifier_map select %L,t.id::text,case when %L::boolean or t.id::text !~ ''^[0-7][0-9A-HJKMNP-TV-Z]{25}$'' then public.generate_ulid(NULL)::text else t.id::text end,coalesce(to_jsonb(t)->>''user'',to_jsonb(t)->>''actor'',(select u."user" from public.user_redbark u where u.id=to_jsonb(t)->>''user_redbark_id'')),jsonb_strip_nulls(jsonb_build_object(''id'',t.id::text,''user'',to_jsonb(t)->>''user'',''user_redbark_id'',to_jsonb(t)->>''user_redbark_id'',''account_id'',to_jsonb(t)->>''account_id'',''provider'',to_jsonb(t)->>''provider'',''connection_id'',to_jsonb(t)->>''connection_id'')) from public.%I t',entity.name,entity.provider,entity.name);
 end loop;
end $$;
create index on identifier_map(entity,old_id);
create index on identifier_map(old_id,owner_id);

-- Cover storage paths include a hash of the property identity. Moving those
-- bytes requires a separate storage migration if pre-ULID records ever exist.
do $$ begin
 if exists(select 1 from public.property where cover_photo_path is not null and id !~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$') then
  raise exception 'Migrate legacy property cover storage before changing property identities';
 end if;
end $$;

-- Recurring decisions hash the exact JSON.stringify array built by
-- apps/web/lib/transactions/automation.ts detectRecurring. Server shape() uses
-- raw database IDs here; public response prefixes are applied afterwards.
create temporary table identifier_recurring_keys on commit drop as
with identities as (
 select connection.owner_id as "user",t.user_redbark_id,t.account_id,t.merchant_id::text as merchant_id,
  upper(coalesce(t.currency,'XXX')) as currency,t.amount>0 as positive,
  trim(regexp_replace(regexp_replace(lower(coalesce(nullif(t.merchant_name,''),t.description,'')),'\m[0-9]{4,}\M','','g'),'\s+',' ','g')) as normalized_name,
  connection.new_id as new_connection,account.new_id as new_account,merchant.new_id as new_merchant
 from public.redbark_transaction t
 join identifier_map connection on connection.entity='user_redbark' and connection.old_id=t.user_redbark_id
 join identifier_map account on account.entity='redbark_account' and account.old_id=t.account_id and account.old_key->>'user_redbark_id'=t.user_redbark_id
 left join identifier_map merchant on merchant.entity='merchant' and merchant.old_id=t.merchant_id::text
), serialized as (
 select "user",'['||to_json(user_redbark_id)::text||','||to_json(account_id)::text||','||to_json(currency)::text||','||positive::text||','||to_json(coalesce(merchant_id,normalized_name))::text||']' as old_key,
  '['||to_json(new_connection)::text||','||to_json(new_account)::text||','||to_json(currency)::text||','||positive::text||','||to_json(coalesce(new_merchant,normalized_name))::text||']' as new_key
 from identities where positive is not null
)
select distinct "user",encode(extensions.digest(old_key,'sha256'),'hex') as old_key,encode(extensions.digest(new_key,'sha256'),'hex') as new_key from serialized;

-- Remember every affected FK, including references from internal worker tables.
create temporary table identifier_foreign_keys on commit drop as
 select c.conrelid::regclass::text as relation,c.conname,pg_get_constraintdef(c.oid) as definition,
        parent.relname as entity,
        (select jsonb_object_agg(pa.attname,ca.attname)
         from unnest(c.confkey,c.conkey) as key(parent_att,child_att)
         join pg_attribute pa on pa.attrelid=c.confrelid and pa.attnum=key.parent_att
         join pg_attribute ca on ca.attrelid=c.conrelid and ca.attnum=key.child_att) as columns
 from pg_constraint c join pg_class parent on parent.oid=c.confrelid
 join identifier_entities e on e.name=parent.relname
 where c.contype='f' and c.connamespace='public'::regnamespace;

-- Views retain their original SQL and privileges. Re-parsing after the column
-- changes makes their existing id fields refer to local identities.
create temporary table identifier_views on commit drop as
 select c.relname,pg_get_viewdef(c.oid,true) as definition,c.reloptions,
        pg_get_userbyid(c.relowner) as owner_name
 from pg_class c where c.relnamespace='public'::regnamespace and c.relkind='v';
create temporary table identifier_view_grants on commit drop as
 select table_name,grantee,privilege_type,is_grantable from information_schema.table_privileges
 where table_schema='public' and table_name in (select relname from identifier_views);
create temporary table identifier_triggers on commit drop as
 select c.relname,t.tgname,t.tgenabled from pg_trigger t join pg_class c on c.oid=t.tgrelid
 where c.relnamespace='public'::regnamespace and not t.tgisinternal
  and (c.relname in (select name from identifier_entities)
   or c.oid in (select relation::regclass from identifier_foreign_keys)
   or c.relname in ('redbark_balance','redbark_account_details','transaction_annotation','income_assignment',
    'budget_assignment','recurring_decision','notification_preference','wealth_request','income_request','budget_editor_state'))
  and c.relname not in ('Account','Authenticator','Session','User','VerificationToken');
do $$ declare item record; begin
 for item in select * from identifier_triggers loop
  execute format('alter table public.%I disable trigger %I',item.relname,item.tgname);
 end loop;
 for item in select * from identifier_foreign_keys loop
  execute format('alter table %s drop constraint %I',item.relation,item.conname);
 end loop;
 execute 'drop view ' || (select string_agg(format('public.%I',relname),', ') from identifier_views);
end $$;

-- Change UUID storage before remapping values, retaining the existing indexes.
do $$ declare item record; begin
 for item in
  select table_name,column_name from information_schema.columns
  where table_schema='public' and data_type='uuid' and
   ((column_name='id' and table_name in (select name from identifier_entities)) or
    (table_name,column_name) in (('redbark_transaction','merchant_id'),('merchant_enrichment_job','merchant_id'),
     ('merchant_logo','merchant_id'),('stripe_transaction','connection_id'),('notification_delivery','device_id')))
 loop
  execute format('alter table public.%I alter column %I drop default',item.table_name,item.column_name);
  execute format('alter table public.%I alter column %I type text using %I::text',item.table_name,item.column_name,item.column_name);
 end loop;
end $$;

-- Resolve composite foreign keys against the original parent identity, rather
-- than assuming provider IDs are globally unique.
do $$ declare fk record; predicate text; begin
 for fk in select * from identifier_foreign_keys where columns ? 'id' order by (entity='user_redbark') loop
  select string_agg(format('to_jsonb(child)->>%L = map.old_key->>%L',value,key),' and ')
  into predicate from jsonb_each_text(fk.columns);
  execute format('update %s child set %I=map.new_id from identifier_map map where map.entity=%L and %s',fk.relation,fk.columns->>'id',fk.entity,predicate);
 end loop;
end $$;

-- Non-FK polymorphic references have the same ownership/scoping checks as their
-- writers. Resolve transaction references before their account scopes change.
update public.transaction_annotation a set transaction_id=m.new_id
from identifier_map m where m.entity='redbark_transaction' and m.old_id=a.transaction_id
 and m.old_key->>'user_redbark_id'=a.user_redbark_id and m.old_key->>'account_id'=a.account_id;
update public.income_assignment a set transaction_id=m.new_id
from identifier_map m where m.old_id=a.transaction_id and m.owner_id=a."user" and
 ((a.provider='bank' and m.entity='redbark_transaction' and m.old_key->>'user_redbark_id'=a.connection_id and m.old_key->>'account_id'=a.account_id)
 or (a.provider='stripe' and m.entity='stripe_transaction' and m.old_key->>'connection_id'=a.connection_id));
update public.transaction_annotation a set account_id=m.new_id
from identifier_map m where m.entity='redbark_account' and m.old_id=a.account_id and m.old_key->>'user_redbark_id'=a.user_redbark_id;
update public.transaction_annotation a set user_redbark_id=m.new_id
from identifier_map m where m.entity='user_redbark' and m.old_id=a.user_redbark_id;
update public.income_assignment a set account_id=m.new_id
from identifier_map m where a.provider='bank' and m.entity='redbark_account' and m.old_id=a.account_id and m.owner_id=a."user" and m.old_key->>'user_redbark_id'=a.connection_id;
update public.income_rule r set account_id=m.new_id
from identifier_map m where r.provider='bank' and m.entity='redbark_account' and m.old_id=r.account_id and m.owner_id=r."user" and (r.connection_id is null or m.old_key->>'user_redbark_id'=r.connection_id);
-- A provider account may have live and test connections. Preserve an old
-- wildcard-account rule's coverage by making one equivalent local scope per
-- connection; retaining only an arbitrary matching connection would lose rules.
insert into public.income_rule("user",name,provider,field,metadata_key,match,pattern,connection_id,account_id,target_type,target_id,enabled,deleted_at,created_at)
select r."user",r.name,r.provider,r.field,r.metadata_key,r.match,r.pattern,c.old_id,r.account_id,r.target_type,r.target_id,r.enabled,r.deleted_at,r.created_at
from public.income_rule r join identifier_map c on c.entity='stripe_connection' and c.owner_id=r."user" and c.old_key->>'account_id'=r.account_id
where r.provider='stripe' and r.connection_id is null and c.old_id<>(select min(first.old_id) from identifier_map first where first.entity='stripe_connection' and first.owner_id=r."user" and first.old_key->>'account_id'=r.account_id);
update public.income_rule r set connection_id=(select min(c.old_id) from identifier_map c where c.entity='stripe_connection' and c.owner_id=r."user" and c.old_key->>'account_id'=r.account_id)
where r.provider='stripe' and r.account_id is not null and r.connection_id is null;
update public.income_rule r set account_id=m.new_id
from identifier_map m where r.provider='stripe' and m.entity='stripe_connection' and m.old_key->>'account_id'=r.account_id
 and m.owner_id=r."user" and (r.connection_id is null or r.connection_id=m.old_id);
do $$ declare relation text; begin
 foreach relation in array array['income_assignment','income_rule'] loop
  execute format('update public.%I r set connection_id=m.new_id from identifier_map m where m.old_id=r.connection_id and m.owner_id=r."user" and m.entity=case r.provider when ''stripe'' then ''stripe_connection'' else ''user_redbark'' end',relation);
  execute format('update public.%I r set target_id=m.new_id from identifier_map m where m.old_id=r.target_id and m.owner_id=r."user" and m.entity=case r.target_type when ''employment'' then ''employment'' when ''rental'' then ''rental_income'' end',relation);
 end loop;
end $$;
update public.asset_valuation v set asset_id=m.new_id from identifier_map m
where m.old_id=v.asset_id and m.owner_id=v."user" and m.entity=case v.kind when 'other' then 'other_asset' else v.kind end;
update public.recurring_decision d set group_key=m.new_key from identifier_recurring_keys m where m."user"=d."user" and m.old_key=d.group_key;

-- Only known identifier fields are rewritten; free text, upstream payloads,
-- credentials and provider cursors are deliberately outside this transformation.
create function pg_temp.remap_identifier(value text, owner_id text, field text default 'id') returns text
language sql stable as $$
 select coalesce((select min(new_id) from identifier_map m where m.old_id=value
  and (m.owner_id is null or m.owner_id=$2)
  and case field
   when 'merchantId' then m.entity='merchant'
   when 'accountId' then m.entity in ('redbark_account','stripe_connection','super_account')
   when 'connectionId' then m.entity in ('user_redbark','stripe_connection')
   when 'transactionId' then m.entity in ('redbark_transaction','stripe_transaction')
   when 'deviceId' then m.entity='push_subscription'
   else true end
  having count(distinct new_id)=1),value)
$$;
create function pg_temp.remap_source_key(value text, owner_id text) returns text
language sql stable as $$
 select case when value like '%:%' then split_part(value,':',1)||':'||pg_temp.remap_identifier(substring(value from position(':' in value)+1),owner_id) else value end
$$;
create function pg_temp.remap_identifier_json(value jsonb, owner_id text, field text default '') returns jsonb
language plpgsql as $$ declare result jsonb; item record; replacement text; candidates integer; begin
 if jsonb_typeof(value)='object' then
  result:='{}';
  for item in select * from jsonb_each(value) loop
   replacement:=null;
   if item.key in ('transactionId','accountId') and value->>'connectionId' is not null and jsonb_typeof(item.value)='string' then
    select min(m.new_id),count(distinct m.new_id) into replacement,candidates from identifier_map m
    where m.owner_id=$2 and
     case item.key when 'transactionId' then m.old_id=item.value#>>'{}' and
      ((m.entity='redbark_transaction' and m.old_key->>'user_redbark_id'=value->>'connectionId' and m.old_key->>'account_id'=value->>'accountId')
       or (m.entity='stripe_transaction' and m.old_key->>'connection_id'=value->>'connectionId'))
     else (m.entity='redbark_account' and m.old_id=item.value#>>'{}' and m.old_key->>'user_redbark_id'=value->>'connectionId')
       or (m.entity='stripe_connection' and m.old_id=value->>'connectionId' and (m.old_id=item.value#>>'{}' or m.old_key->>'account_id'=item.value#>>'{}')) end;
    if candidates>1 then raise exception 'Ambiguous saved % for connection %',item.key,value->>'connectionId'; end if;
   end if;
   result:=result||jsonb_build_object(item.key,case when replacement is null then pg_temp.remap_identifier_json(item.value,owner_id,item.key) else to_jsonb(replacement) end);
  end loop;
  return result;
 elsif jsonb_typeof(value)='array' then
  select coalesce(jsonb_agg(pg_temp.remap_identifier_json(v,owner_id,field) order by ord),'[]') into result
  from jsonb_array_elements(value) with ordinality as e(v,ord);
  return result;
 elsif jsonb_typeof(value)='string' and (field in ('sourceKey','fundingSourceKey','itemOrder') or (field='id' and value#>>'{}' like '%:%')) then
  return to_jsonb(pg_temp.remap_source_key(value#>>'{}',owner_id));
 elsif jsonb_typeof(value)='string' and (field='id' or field ~ '(Id|Ids|_id|_ids)$') then
  return to_jsonb(pg_temp.remap_identifier(value#>>'{}',owner_id,case when field ~ 'Ids$' then left(field,-1) else field end));
 end if;
 return value;
end $$;
update public.budget_matching_rule r set conditions=pg_temp.remap_identifier_json(conditions,"user"),seed_transactions=pg_temp.remap_identifier_json(seed_transactions,"user");
update public.transaction_rule set conditions=pg_temp.remap_identifier_json(conditions,"user");
update public.notification_preference set config=pg_temp.remap_identifier_json(config,"user");
update public.notification_delivery set payload=pg_temp.remap_identifier_json(payload,"user");
update public.wealth_request set command=pg_temp.remap_identifier_json(command,"user"),result=pg_temp.remap_identifier_json(result,"user");
update public.income_request set command=pg_temp.remap_identifier_json(command,"user"),
 result=case when command->>'action' in ('receipt.assign','receipt.clear')
  then jsonb_set(pg_temp.remap_identifier_json(result,"user"),'{id}',pg_temp.remap_identifier_json(command->'source',"user")->'transactionId')
  else pg_temp.remap_identifier_json(result,"user") end;

-- Native text IDs normally already are ULIDs. Migrate any historical values and
-- their source keys as well so the postcondition holds for every existing row.
update public.budget_assignment set source_key=pg_temp.remap_source_key(source_key,"user"),funding_source_key=pg_temp.remap_source_key(funding_source_key,"user");
update public.budget_matching_rule set source_key=pg_temp.remap_source_key(source_key,"user");
update public.budget_editor_state s set item_order=array(select pg_temp.remap_source_key(value,s."user") from unnest(s.item_order) value);

do $$ declare entity record; predicate text; begin
 for entity in select * from identifier_entities loop
  if entity.provider then
   execute format('alter table public.%I rename column id to remote_id',entity.name);
   execute format('alter table public.%I add column id text default public.generate_ulid(NULL)::text',entity.name);
   predicate := case when entity.name='stripe_transaction'
    then 't.connection_id=pg_temp.remap_identifier(m.old_key->>''connection_id'',m.owner_id,''connectionId'')'
    else 't.user_redbark_id=pg_temp.remap_identifier(m.old_key->>''user_redbark_id'',m.owner_id,''connectionId'')' end;
   if entity.name in ('redbark_transaction','redbark_holding','redbark_trade') then
    predicate:=predicate||' and t.account_id=pg_temp.remap_identifier(m.old_key->>''account_id'',m.owner_id,''accountId'')';
   elsif entity.name='redbark_institution' then
    predicate:=predicate||' and t.provider=m.old_key->>''provider''';
   end if;
   execute format('update public.%I t set id=m.new_id from identifier_map m where m.entity=%L and m.old_id=t.remote_id and %s',entity.name,entity.name,predicate);
   -- The primary key follows the renamed remote column. Preserve its scope as
   -- the ingestion uniqueness constraint and make id the canonical primary key.
   execute format('alter table public.%I drop constraint %I',entity.name,entity.name||'_pkey');
   execute format('alter table public.%I alter column id set not null, add primary key(id)',entity.name);
  else
   execute format('update public.%I t set id=m.new_id from identifier_map m where m.entity=%L and t.id::text=m.old_id',entity.name,entity.name);
  end if;
  execute format('alter table public.%I alter column id set default public.generate_ulid(NULL)::text',entity.name);
  execute format('alter table public.%I add constraint %I check(id ~ ''^[0-7][0-9A-HJKMNP-TV-Z]{25}$'')',entity.name,entity.name||'_id_ulid');
 end loop;
end $$;

alter table public.user_redbark rename column account_id to remote_id;
alter table public.stripe_connection rename column account_id to remote_id;
alter table public.redbark_account rename column connection to remote_connection_id;
alter table public.redbark_holding rename column instrument_id to remote_instrument_id;
-- The old account-only unique constraint followed id's rename; it must not make
-- remote accounts globally unique across independent authorized user links.
alter table public.redbark_account drop constraint redbark_account_id_unique_cnstr;
alter table public.redbark_account add unique(user_redbark_id,remote_id),add unique(user_redbark_id,id);
alter table public.redbark_category add unique(user_redbark_id,remote_id),add unique(user_redbark_id,id);
alter table public.redbark_institution add unique(user_redbark_id,provider,remote_id),add unique(user_redbark_id,provider,id);
alter table public.redbark_holding add unique(user_redbark_id,account_id,remote_id);
alter table public.redbark_trade add unique(user_redbark_id,account_id,remote_id);
alter table public.redbark_transaction add unique(user_redbark_id,account_id,remote_id);
alter table public.stripe_transaction add unique(connection_id,remote_id);
drop index public.redbark_transaction_date_idx;
create index redbark_transaction_date_idx on public.redbark_transaction(user_redbark_id,account_id,date desc,id) where deleted_at is null;
drop index public.redbark_transaction_bill_matching;
create index redbark_transaction_bill_matching on public.redbark_transaction(user_redbark_id,date,account_id,id) where deleted_at is null and amount<0;
drop index public.redbark_trade_date_idx;
create index redbark_trade_date_idx on public.redbark_trade(user_redbark_id,account_id,trade_date desc,id) where deleted_at is null;

do $$ declare relation text; pk text; definition text; begin
 foreach relation in array array['redbark_balance','redbark_account_details','transaction_annotation','income_assignment','budget_assignment','recurring_decision'] loop
  select c.conname,pg_get_constraintdef(c.oid) into pk,definition from pg_constraint c where c.conrelid=format('public.%I',relation)::regclass and c.contype='p';
  execute format('alter table public.%I add column id text not null default public.generate_ulid(NULL)::text',relation);
  execute format('alter table public.%I drop constraint %I,add %s,add primary key(id)',relation,pk,replace(definition,'PRIMARY KEY','UNIQUE'));
  execute format('alter table public.%I add constraint %I check(id ~ ''^[0-7][0-9A-HJKMNP-TV-Z]{25}$'')',relation,relation||'_id_ulid');
 end loop;
end $$;

-- Reinstall the projection against remote uniqueness keys. Local foreign keys
-- are resolved inside the ledger transaction, including late category parents.
create or replace function public.redbark_project_resource(r public.redbark_resource,p_link_id text default null)
returns void language plpgsql security invoker set search_path='' as $$
declare u public.user_redbark; target_table text; institution jsonb;
 local_account text; local_institution text; local_category text;
begin
 if r.kind not in ('account','account_item','institution','category','balance','account_details','holding','trade','transaction') then return; end if;
 for u in select * from public.user_redbark where remote_id=r.source_account_id and (p_link_id is null or id=p_link_id) loop
  if r.kind='account' then
   update public.user_redbark set payload=r.payload,observed_at=r.observed_at,plan=r.payload->>'plan',status=r.payload->>'status',
    entitlements=r.payload->'entitlements',limits=r.payload->'limits',billing=r.payload->'billing',timezone=r.payload->>'timezone',
    api_version=r.payload->>'api_version',modified_at=r.observed_at where id=u.id;
  elsif r.kind='institution' then
   insert into public.redbark_institution(user_redbark_id,provider,remote_id,payload,directory_observed_at,observed_at,changed_at,deleted_at)
   values(u.id,r.payload->>'provider',r.payload->>'id',r.payload,r.observed_at,r.observed_at,r.changed_at,r.deleted_at)
   on conflict(user_redbark_id,provider,remote_id) do update set payload=excluded.payload,directory_observed_at=excluded.directory_observed_at,
    observed_at=excluded.observed_at,changed_at=excluded.changed_at,deleted_at=excluded.deleted_at;
  elsif r.kind='account_item' then
   institution:=r.payload->'institution'; local_institution:=null;
   if institution->>'id' is not null then
    insert into public.redbark_institution(user_redbark_id,provider,remote_id,payload,observed_at,changed_at)
    values(u.id,r.payload->>'provider',institution->>'id',institution,r.observed_at,r.changed_at)
    on conflict(user_redbark_id,provider,remote_id) do update set
     payload=case when redbark_institution.directory_observed_at is null then excluded.payload else redbark_institution.payload end,
     observed_at=case when redbark_institution.directory_observed_at is null then excluded.observed_at else redbark_institution.observed_at end,
     changed_at=case when redbark_institution.directory_observed_at is null and redbark_institution.payload is distinct from excluded.payload then excluded.changed_at else redbark_institution.changed_at end
    returning id into local_institution;
   end if;
   insert into public.redbark_account(user_redbark_id,remote_id,"user",remote_connection_id,provider,category,name,type,account_number,currency,status,
    institution_id,institution_name,institution_logo,is_livemode,last_updated_at,payload,observed_at,changed_at,deleted_at)
   values(u.id,r.resource_id,u."user",r.payload->>'connection',r.payload->>'provider',r.payload->>'category',r.payload->>'name',r.payload->>'type',
    r.payload->>'account_number',r.payload->>'currency',r.payload->>'status',local_institution,institution->>'name',institution->>'logo',
    (r.payload->>'livemode')::boolean,(r.payload->>'last_updated_at')::timestamptz,r.payload,r.observed_at,r.changed_at,r.deleted_at)
   on conflict(user_redbark_id,remote_id) do update set remote_connection_id=excluded.remote_connection_id,provider=excluded.provider,category=excluded.category,
    name=excluded.name,type=excluded.type,account_number=excluded.account_number,currency=excluded.currency,status=excluded.status,
    institution_id=excluded.institution_id,institution_name=excluded.institution_name,institution_logo=excluded.institution_logo,
    is_livemode=excluded.is_livemode,last_updated_at=excluded.last_updated_at,payload=excluded.payload,observed_at=excluded.observed_at,
    changed_at=excluded.changed_at,deleted_at=excluded.deleted_at;
  elsif r.kind='category' then
   insert into public.redbark_category(user_redbark_id,remote_id,payload,parent_id,observed_at,changed_at,deleted_at)
   values(u.id,r.resource_id,r.payload,(select id from public.redbark_category where user_redbark_id=u.id and remote_id=r.payload->>'parent'),
    r.observed_at,r.changed_at,r.deleted_at)
   on conflict(user_redbark_id,remote_id) do update set payload=excluded.payload,parent_id=excluded.parent_id,
    observed_at=excluded.observed_at,changed_at=excluded.changed_at,deleted_at=excluded.deleted_at returning id into local_category;
   update public.redbark_category set parent_id=local_category where user_redbark_id=u.id and source_parent_id=r.resource_id and parent_id is distinct from local_category;
   update public.redbark_transaction set category_id=local_category where user_redbark_id=u.id and source_category_id=r.resource_id and category_id is distinct from local_category;
  else
   if r.payload->>'account' is distinct from r.scope_id then raise exception 'Resource account does not match scope' using errcode='22023'; end if;
   select id into local_account from public.redbark_account where user_redbark_id=u.id and remote_id=r.scope_id;
   if local_account is null then raise exception 'Resource account is unavailable' using errcode='23503'; end if;
   target_table:='redbark_'||r.kind;
   if r.kind in ('balance','account_details') then
    execute format('insert into public.%I(user_redbark_id,account_id,payload,observed_at,changed_at,deleted_at) values($1,$2,$3,$4,$5,$6)
     on conflict(user_redbark_id,account_id) do update set payload=excluded.payload,observed_at=excluded.observed_at,changed_at=excluded.changed_at,deleted_at=excluded.deleted_at',target_table)
    using u.id,local_account,r.payload,r.observed_at,r.changed_at,r.deleted_at;
   else
    execute format('insert into public.%I(user_redbark_id,account_id,remote_id,payload,observed_at,changed_at,deleted_at) values($1,$2,$3,$4,$5,$6,$7)
     on conflict(user_redbark_id,account_id,remote_id) do update set payload=excluded.payload,observed_at=excluded.observed_at,changed_at=excluded.changed_at,deleted_at=excluded.deleted_at',target_table)
    using u.id,local_account,r.resource_id,r.payload,r.observed_at,r.changed_at,r.deleted_at;
    if r.kind='transaction' then
     update public.redbark_transaction set category_id=(select id from public.redbark_category where user_redbark_id=u.id and remote_id=r.payload->>'category')
     where user_redbark_id=u.id and account_id=local_account and remote_id=r.resource_id;
    end if;
   end if;
  end if;
 end loop;
end $$;

-- Stored function bodies are text and do not follow column renames. Keep the
-- existing security attributes/ACLs, changing only the reviewed identity tokens.
create temporary table identifier_functions on commit drop as
 select p.oid,p.oid::regprocedure::text as signature,p.proname,pg_get_functiondef(p.oid) as definition,
        pg_get_userbyid(p.proowner) as owner_name,p.proacl
 from pg_proc p where p.pronamespace='public'::regnamespace and p.proname in (
 'redbark_user_link_trigger','redbark_consumer','merchant_link_transaction','merchant_enrichment',
 'income_validate_links','income_candidates','notification_user_command','notification_enqueue','notification_finish','stash_save_rule',
 'stripe_connect','stripe_cache_rows','stripe_checkpoint','stripe_release','stripe_fail','stripe_disconnect',
 'stripe_request_sync','stripe_refresh_pending');
do $$ declare fn record; definition text; changed_signature boolean; signature text; privilege record; begin
 for fn in select * from identifier_functions loop
  definition:=fn.definition;
  changed_signature:=fn.proname in ('stripe_connect','stripe_cache_rows','stripe_checkpoint','stripe_release','stripe_fail','stripe_disconnect','stripe_request_sync','stripe_refresh_pending','notification_enqueue','notification_finish','stash_save_rule');
  if fn.proname in ('redbark_user_link_trigger','redbark_consumer','stripe_connect') then
   definition:=regexp_replace(definition,'\maccount_id\M','remote_id','g');
  elsif fn.proname='income_validate_links' then
   definition:=replace(definition,'c.account_id=new.account_id','c.id=new.account_id');
  elsif fn.proname='income_candidates' then
   definition:=replace(definition,'t.id,c.account_id,c.name','t.id,c.id,c.name');
  end if;
  if fn.proname in ('merchant_link_transaction','merchant_enrichment') then
   definition:=replace(definition,'mid uuid','mid text');
   definition:=replace(definition,'(p_data->>''id'')::uuid','p_data->>''id''');
  elsif fn.proname='notification_user_command' then
   definition:=replace(definition,'(p_data->>''id'')::uuid','p_data->>''id''');
  elsif fn.proname='stripe_cache_rows' then
   definition:=replace(definition,'and id=item->>''id''','and remote_id=item->>''id''');
   definition:=replace(definition,'stripe_transaction(connection_id,"user",id,','stripe_transaction(connection_id,"user",remote_id,');
   definition:=replace(definition,'on conflict(connection_id,id)','on conflict(connection_id,remote_id)');
  end if;
  definition:=replace(definition,'p_connection uuid','p_connection text');
  if fn.proname='stripe_connect' then
   definition:=replace(replace(definition,'RETURNS uuid','RETURNS text'),'result_id uuid','result_id text');
  elsif fn.proname='notification_enqueue' then
   definition:=replace(definition,'p_device uuid DEFAULT NULL::uuid','p_device text DEFAULT NULL::text');
  elsif fn.proname in ('notification_finish','stash_save_rule') then
   definition:=replace(definition,'p_id uuid','p_id text');
  end if;
  if definition=fn.definition then raise exception 'Identity migration expected to update function %',fn.signature; end if;
  if changed_signature then execute format('drop function %s',fn.signature); end if;
  execute definition;
  if changed_signature then
   select p.oid::regprocedure::text into strict signature from pg_proc p where p.pronamespace='public'::regnamespace and p.proname=fn.proname;
   execute format('alter function %s owner to %I',signature,fn.owner_name);
   execute format('revoke all on function %s from public,anon,authenticated,service_role',signature);
   for privilege in select * from aclexplode(coalesce(fn.proacl,acldefault('f',(select oid from pg_roles where rolname=fn.owner_name)))) loop
    execute format('grant %s on function %s to %s%s',privilege.privilege_type,signature,
     case when privilege.grantee=0 then 'public' else quote_ident(pg_get_userbyid(privilege.grantee)) end,
     case when privilege.is_grantable then ' with grant option' else '' end);
   end loop;
  end if;
 end loop;
end $$;

-- A missing remote parent must remain unresolved; mixing its remote identifier
-- with a local parent ID would silently sever category traversal.
create or replace function public.stash_transaction_category_names(p_user text)
returns setof text language sql stable security invoker set search_path='' as $$
 with recursive available as (
  select c.user_redbark_id,c.id,c.name from public.redbark_category c
  join public.user_redbark u on u.id=c.user_redbark_id and u."user"=p_user
  where c.parent_id is null and c.source_parent_id is null and c.deleted_at is null and c.archived is not true
   and length(trim(c.name))>0 and length(c.name)<=100
  union all
  select c.user_redbark_id,c.id,c.name from public.redbark_category c
  join available parent on parent.user_redbark_id=c.user_redbark_id and parent.id=c.parent_id
  where c.deleted_at is null and c.archived is not true and length(trim(c.name))>0 and length(c.name)<=100
 ) select distinct c.name from available c where not exists(
  select 1 from public.redbark_category child where child.user_redbark_id=c.user_redbark_id and child.parent_id=c.id and child.deleted_at is null);
$$;

do $$ declare view_row record; definition text; privilege record; fk record; trigger_row record; begin
 for fk in select * from identifier_foreign_keys loop
  execute format('alter table %s add constraint %I %s',fk.relation,fk.conname,fk.definition);
 end loop;
 for view_row in select * from identifier_views order by (relname='liability_dto'),relname loop
  definition:=replace(view_row.definition,'u.account_id','u.remote_id');
  if view_row.relname='income_stripe_dto' then
   definition:=regexp_replace(definition,'\maccount_id\M','remote_id','g');
   definition:=replace(definition,'''accountId''','''remoteId''');
  end if;
  execute format('create view public.%I%s as %s',view_row.relname,
   case when view_row.reloptions is null then '' else ' with ('||array_to_string(view_row.reloptions,',')||')' end,definition);
  execute format('alter view public.%I owner to %I',view_row.relname,view_row.owner_name);
  execute format('revoke all on public.%I from public,anon,authenticated,service_role',view_row.relname);
  for privilege in select * from identifier_view_grants where table_name=view_row.relname loop
   execute format('grant %s on public.%I to %s%s',privilege.privilege_type,view_row.relname,
    case when privilege.grantee='PUBLIC' then 'public' else quote_ident(privilege.grantee) end,
    case when privilege.is_grantable='YES' then ' with grant option' else '' end);
  end loop;
 end loop;
 for trigger_row in select * from identifier_triggers loop
  execute format('alter table public.%I %s trigger %I',trigger_row.relname,
   case trigger_row.tgenabled when 'O' then 'enable' when 'A' then 'enable always' when 'R' then 'enable replica' else 'disable' end,trigger_row.tgname);
 end loop;
end $$;

drop function pg_temp.remap_source_key(text,text);
drop function pg_temp.remap_identifier_json(jsonb,text,text);
drop function pg_temp.remap_identifier(text,text,text);
notify pgrst,'reload schema';
