-- Existing employment amounts are converted only when cents preserve their original values.
-- Live aggregate audit: one row, zero invalid/sub-cent/round-trip changes (2026-10-09).
alter table public.user_preferences add column if not exists is_stripe_integration_enabled boolean not null default false,add column if not exists stripe_api_key text;
do $$ begin
 if exists(select 1 from public.employment where annual_salary<0 or annual_salary>='Infinity'::real or net_pay<0 or net_pay>='Infinity'::real or annual_bonus_amount<0 or annual_bonus_amount>='Infinity'::real
  or annual_salary::numeric<>round(annual_salary::numeric,2) or net_pay::numeric<>round(net_pay::numeric,2) or annual_bonus_amount::numeric<>round(annual_bonus_amount::numeric,2)
  or (annual_salary::numeric(18,2))::real is distinct from annual_salary or (net_pay::numeric(18,2))::real is distinct from net_pay or (annual_bonus_amount::numeric(18,2))::real is distinct from annual_bonus_amount) then
  raise exception 'Existing employment amounts require review before decimal conversion';
 end if;
end $$;
alter table public.employment alter column annual_salary type numeric(18,2) using annual_salary::numeric(18,2),alter column net_pay type numeric(18,2) using net_pay::numeric(18,2),alter column annual_bonus_amount type numeric(18,2) using annual_bonus_amount::numeric(18,2);
alter table public.employment add column pay_day_of_month_2 smallint;
alter table public.employment add constraint employment_income_amounts check((annual_salary is null or annual_salary>=0 and annual_salary<'Infinity'::numeric) and (net_pay is null or net_pay>=0 and net_pay<'Infinity'::numeric) and (annual_bonus_amount is null or annual_bonus_amount>=0 and annual_bonus_amount<'Infinity'::numeric));
alter table public.employment add constraint employment_income_dates check((end_date is null or end_date>=start_date) and (resign_date is null or resign_date>=start_date)) not valid;
alter table public.employment add constraint employment_income_days check((pay_day_of_week is null or pay_day_of_week between 0 and 6) and (pay_day_of_month is null or pay_day_of_month between 1 and 31) and (pay_day_of_month_2 is null or pay_frequency='x2m' and pay_day_of_month is not null and pay_day_of_month_2 between 1 and 31 and pay_day_of_month_2<>pay_day_of_month)) not valid;
alter table public.employment add constraint employment_income_rates check((annual_bonus_percent is null or annual_bonus_percent between 0 and 100) and (au_super_percent is null or au_super_percent between 0 and 100)) not valid;
alter table public.employer add column "user" text references public."User"(id) on delete cascade;
create index employment_income_owner on public.employment("user",id);
create index employer_income_owner on public.employer("user",id);

create table public.rental_income (
 id text primary key default public.generate_ulid(),"user" text not null references public."User"(id) on delete cascade,
 name text not null check(length(name) between 1 and 160),property_id text not null references public.property(id),
 amount public.wealth_money not null,currency public.wealth_currency not null,frequency public.wealth_frequency not null,
 start_date date not null,end_date date,next_due date not null,linked_account text references public.redbark_account(id),deleted_at timestamptz,created_at timestamptz not null default now(),
 check(end_date is null or end_date>=start_date),check(next_due>=start_date and (end_date is null or next_due<=end_date))
);
create table public.stripe_connection (
 id uuid primary key default gen_random_uuid(),"user" text not null references public."User"(id) on delete cascade,
 account_id text not null check(account_id ~ '^acct_[A-Za-z0-9]+$'),name text not null check(length(name) between 1 and 160),livemode boolean not null,
 disabled_at timestamptz,last_success_at timestamptz,last_error_code text,failure_count integer not null default 0 check(failure_count>=0),next_sync_at timestamptz not null default now(),
 lease_token uuid,lease_until timestamptz,sync_cursor text,sync_from bigint not null default 0 check(sync_from>=0),sync_until bigint check(sync_until>=sync_from),
 unique("user",account_id,livemode),unique("user",id),check((lease_token is null)=(lease_until is null))
);
create index stripe_connection_due on public.stripe_connection(next_sync_at) where disabled_at is null;
create table public.stripe_attempt(id uuid primary key default gen_random_uuid(),"user" text not null references public."User"(id) on delete cascade,kind text not null check(kind in ('authorize','sync')),created_at timestamptz not null default now());
create index stripe_attempt_owner on public.stripe_attempt("user",kind,created_at desc);
create table public.stripe_transaction (
 connection_id uuid not null,"user" text not null references public."User"(id) on delete cascade,id text not null check(length(id) between 1 and 255),date timestamptz not null check(isfinite(date)),
 amount bigint not null check(abs(amount::numeric)<=9007199254740991),fee bigint not null check(abs(fee::numeric)<=9007199254740991),net bigint not null check(abs(net::numeric)<=9007199254740991 and net::numeric=amount::numeric-fee::numeric),
 currency public.wealth_currency not null,status text not null check(status in ('available','pending')),type text not null check(length(type) between 1 and 100),reporting_category text not null check(length(reporting_category)<=100),
 source_id text check(length(source_id)<=255),customer_id text check(length(customer_id)<=255),description text not null check(length(description)<=4000),metadata jsonb not null default '{}' check(jsonb_typeof(metadata)='object' and octet_length(metadata::text)<=200000),observed_at timestamptz not null default now(),
 primary key(connection_id,id),foreign key("user",connection_id) references public.stripe_connection("user",id) on delete cascade
);
create index stripe_transaction_income on public.stripe_transaction("user",date desc,connection_id,id);
create index stripe_transaction_pending on public.stripe_transaction("user",connection_id,observed_at) where status='pending';
create table public.income_rule (
 id text primary key default public.generate_ulid(),"user" text not null references public."User"(id) on delete cascade,name text not null check(length(name) between 1 and 160),
 provider text not null check(provider in ('bank','stripe')),field text not null check(field in ('description','customerId','metadata')),metadata_key text check(length(metadata_key) between 1 and 40),match text not null check(match in ('exact','contains')),pattern text not null check(length(pattern) between 1 and 200),
 connection_id text,account_id text,target_type text not null check(target_type in ('employment','rental','transfer')),target_id text,enabled boolean not null default true,deleted_at timestamptz,created_at timestamptz not null default now(),
 check((field='metadata')=(metadata_key is not null)),check(provider<>'bank' or field='description'),check(field<>'customerId' or match='exact'),check((target_type in ('employment','rental'))=(target_id is not null))
);
create index income_rule_owner on public.income_rule("user",id) where deleted_at is null;
create table public.income_assignment (
 "user" text not null references public."User"(id) on delete cascade,provider text not null check(provider in ('bank','stripe')),connection_id text not null,account_id text not null default '',transaction_id text not null,
 target_type text not null check(target_type in ('employment','rental','transfer','ignore')),target_id text,updated_at timestamptz not null default now(),
 primary key("user",provider,connection_id,account_id,transaction_id),check((target_type in ('employment','rental'))=(target_id is not null))
);
create table public.income_request (
 "user" text not null references public."User"(id) on delete cascade,request_id uuid not null,command jsonb not null,result jsonb not null,created_at timestamptz not null default now(),primary key("user",request_id)
);
create index income_request_rate on public.income_request("user",created_at desc);
create index rental_income_owner on public.rental_income("user",id);
create index redbark_transaction_income on public.redbark_transaction(user_redbark_id,date,account_id,id) where deleted_at is null and status='posted' and amount>0;

do $$ declare table_name text; begin
 foreach table_name in array array['employer','employment','user_preferences','rental_income','stripe_connection','stripe_attempt','stripe_transaction','income_rule','income_assignment','income_request'] loop
  execute format('alter table public.%I enable row level security',table_name);
  execute format('revoke all on public.%I from public,anon,authenticated',table_name);
  execute format('grant select,insert,update,delete on public.%I to service_role',table_name);
 end loop;
end $$;

create function public.income_target_accepts(p_user text,p_type text,p_id text,p_provider text,p_account text,p_currency text) returns boolean language sql stable security invoker set search_path='' as $$
 select case p_type
  when 'employment' then exists(select 1 from public.employment where id=p_id and "user"=p_user and upper(pay_currency)=p_currency and (p_provider='stripe' or linked_pay_account is null or linked_pay_account=p_account))
  when 'rental' then exists(select 1 from public.rental_income where id=p_id and "user"=p_user and currency=p_currency and (p_provider='stripe' or linked_account is null or linked_account=p_account))
  when 'transfer' then p_id is null when 'ignore' then p_id is null else false end;
$$;
create function public.income_receipt_date(p_value text) returns date language plpgsql immutable strict security invoker set search_path='' as $$
declare result date; begin
 if p_value ~ '^\d{4}-\d{2}-\d{2}$' then
  result:=p_value::date;if to_char(result,'YYYY-MM-DD')<>p_value then return null; end if;return result;
 elsif p_value ~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$' then
  return (p_value::timestamptz at time zone 'Australia/Perth')::date;
 end if;
 return null;
exception when invalid_datetime_format or datetime_field_overflow then return null;
end $$;
-- Stripe API denominations differ from ISO (ISK/UGX retain cents; MGA uses whole units).
-- Explicit presentment allowlist verified at https://docs.stripe.com/currencies (2026-10-09).
-- Fees/net retain their API scale; whole-unit payout restrictions do not apply here.
create function public.stripe_major(p_amount numeric,p_currency text) returns numeric language sql immutable strict security invoker set search_path='' as $$
 select case
 when upper(p_currency)=any(array['BIF','CLP','DJF','GNF','JPY','KMF','KRW','MGA','PYG','RWF','VND','VUV','XAF','XOF','XPF']) then p_amount
 when upper(p_currency)=any(array['USD','AED','AFN','ALL','AMD','ANG','AOA','ARS','AUD','AWG','AZN','BAM','BBD','BDT','BMD','BND','BOB','BRL','BSD','BWP','BYN','BZD','CAD','CDF','CHF','CNY','COP','CRC','CVE','CZK','DKK','DOP','DZD','EGP','ETB','EUR','FJD','FKP','GBP','GEL','GIP','GMD','GTQ','GYD','HKD','HNL','HTG','HUF','IDR','ILS','INR','ISK','JMD','KES','KGS','KHR','KYD','KZT','LAK','LBP','LKR','LRD','LSL','MAD','MDL','MKD','MMK','MNT','MOP','MUR','MVR','MWK','MXN','MYR','MZN','NAD','NGN','NIO','NOK','NPR','NZD','PAB','PEN','PGK','PHP','PKR','PLN','QAR','RON','RSD','RUB','SAR','SBD','SCR','SEK','SGD','SHP','SLE','SOS','SRD','STD','SZL','THB','TJS','TOP','TRY','TTD','TWD','TZS','UAH','UGX','UYU','UZS','WST','XCD','XCG','YER','ZAR','ZMW']) then p_amount/100
 else null end;
$$;
create function public.income_candidates(p_user text,p_from date,p_to date,p_provider text,p_currency text,p_mode text) returns table(
 provider text,connection_id text,account_id text,transaction_id text,provider_account text,account_name text,receipt_date date,description text,customer_id text,metadata jsonb,currency text,amount numeric,fee numeric,net numeric,kind text,observed_at timestamptz
) language sql stable security invoker set search_path='' as $$
 select 'bank',t.user_redbark_id,t.account_id,t.id,t.account_id,coalesce(a.name,'Bank account'),public.income_receipt_date(t.date),coalesce(t.description,''),null::text,'{}'::jsonb,upper(coalesce(t.currency,'UNKNOWN')),public.wealth_bank_major(t.amount,t.currency),0::numeric,public.wealth_bank_major(t.amount,t.currency),'income',t.observed_at
 from public.redbark_transaction t join public.redbark_account a on a.user_redbark_id=t.user_redbark_id and a.id=t.account_id and a."user"=p_user join public.user_redbark u on u.id=a.user_redbark_id and u."user"=p_user
 left join public.transaction_annotation annotation on annotation."user"=p_user and annotation.user_redbark_id=t.user_redbark_id and annotation.account_id=t.account_id and annotation.transaction_id=t.id
 left join public.redbark_category category on category.user_redbark_id=t.user_redbark_id and category.id=t.category_id and category.deleted_at is null
 left join public.merchant merchant on merchant.id=t.merchant_id
 left join lateral(select r.is_transfer from public.transaction_rule r where r."user"=p_user and r.enabled and strpos(lower(coalesce(merchant.merchant_name,t.merchant_name,'')||' '||coalesce(t.description,'')),lower(r.pattern))>0 and (r.direction='any' or r.direction='income' and public.wealth_bank_major(t.amount,t.currency)>0) order by r.created_at,r.id limit 1) matched_rule on true
 where p_provider='bank' and t.deleted_at is null and a.deleted_at is null and t.status='posted' and t.amount>0 and t.date>=(p_from-1)::text and t.date<(p_to+2)::text and public.income_receipt_date(t.date) between p_from and p_to and (p_currency is null or upper(t.currency)=p_currency)
 and not coalesce(annotation.is_transfer,matched_rule.is_transfer,category.name ~* 'transfer',false)
 union all
 select 'stripe',t.connection_id::text,'',t.id,c.account_id,c.name,(t.date at time zone 'Australia/Perth')::date,t.description,t.customer_id,t.metadata,t.currency,public.stripe_major(t.amount,t.currency),public.stripe_major(t.fee,t.currency),public.stripe_major(t.net,t.currency),case when t.type='stripe_fee' then 'fee' when t.amount<0 then 'refund' else 'income' end,t.observed_at
 from public.stripe_transaction t join public.stripe_connection c on c.id=t.connection_id and c."user"=p_user and c.livemode=(p_mode='live')
 where p_provider='stripe' and t."user"=p_user and t.status='available' and t.date>=p_from::timestamp at time zone 'Australia/Perth' and t.date<(p_to+1)::timestamp at time zone 'Australia/Perth' and (p_currency is null or t.currency=p_currency)
 and (t.type in ('charge','payment') and t.amount>0 or t.type in ('refund','payment_refund','payment_failure_refund','payment_reversal','stripe_fee') and t.amount<0);
$$;
create function public.income_receipts(p_user text,p_from date,p_to date,p_provider text default 'bank',p_currency text default null,p_page integer default 1,p_limit integer default 100,p_mode text default 'live') returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare row_count integer; result jsonb; begin
 perform public.income_require_owner(p_user);
 if p_from is null or p_to is null or not isfinite(p_from) or not isfinite(p_to) or p_from>p_to or p_to-p_from>366 or p_provider is null or p_provider not in ('bank','stripe') or p_mode is null or p_mode not in ('live','test') or p_provider='bank' and p_mode<>'live' or p_currency is not null and p_currency!~'^[A-Z]{3}$' or p_page is null or p_limit is null or p_page<1 or p_page>100000 or p_limit<1 or p_limit>200 then raise exception using errcode='P0001',message='Income receipt filters are invalid'; end if;
 select count(*) into row_count from (select 1 from public.income_candidates(p_user,p_from,p_to,p_provider,p_currency,p_mode) limit 10001) scoped;
 if row_count>10000 then raise exception using errcode='P0001',message='Narrow the date or currency filter to at most 10000 receipts'; end if;
 if p_provider='bank' and (select count(*) from public.transaction_rule where "user"=p_user)>200 then raise exception using errcode='P0001',message='Reduce the number of transaction rules before continuing'; end if;
 if (select count(*) from public.income_rule where "user"=p_user and deleted_at is null)>200 then raise exception using errcode='P0001',message='Archive income rules to keep at most 200 active records'; end if;
 with candidates as materialized(select * from public.income_candidates(p_user,p_from,p_to,p_provider,p_currency,p_mode)),
 matches as(select c.*,a.target_type manual_type,a.target_id manual_id,r.rule_ids,r.target_types,r.target_ids from candidates c
  left join public.income_assignment a on a."user"=p_user and a.provider=c.provider and a.connection_id=c.connection_id and a.account_id=c.account_id and a.transaction_id=c.transaction_id and public.income_target_accepts(p_user,a.target_type,a.target_id,c.provider,c.account_id,c.currency)
  left join lateral(select array_agg(rule.id order by rule.id) rule_ids,array_agg(rule.target_type order by rule.id) target_types,array_agg(rule.target_id order by rule.id) target_ids from public.income_rule rule
   where rule."user"=p_user and rule.deleted_at is null and rule.enabled and rule.provider=c.provider and (rule.connection_id is null or rule.connection_id=c.connection_id) and (rule.account_id is null or rule.account_id=c.provider_account)
   and public.income_target_accepts(p_user,rule.target_type,rule.target_id,c.provider,c.account_id,c.currency)
   and case rule.field
    when 'description' then case rule.match when 'exact' then lower(btrim(c.description))=lower(rule.pattern) else strpos(lower(c.description),lower(rule.pattern))>0 end
    when 'customerId' then c.customer_id=rule.pattern
    when 'metadata' then case rule.match when 'exact' then c.metadata->>rule.metadata_key=rule.pattern else strpos(c.metadata->>rule.metadata_key,rule.pattern)>0 end
   end) r on true),
 resolved as(select m.*,case when manual_type is not null then manual_type when cardinality(rule_ids)=1 then target_types[1] end resolved_type,case when manual_type is not null then manual_id when cardinality(rule_ids)=1 then target_ids[1] end resolved_id,
  case when manual_type='ignore' then 'ignored' when manual_type='transfer' then 'transfer' when manual_type is not null then 'manual' when cardinality(rule_ids)>1 then 'ambiguous' when cardinality(rule_ids)=1 and target_types[1]='transfer' then 'transfer' when cardinality(rule_ids)=1 then 'automatic' else 'unassigned' end classification from matches m),
 shaped as(select r.*,jsonb_build_object('source',case when provider='bank' then jsonb_build_object('provider',provider,'connectionId',connection_id,'accountId',account_id,'transactionId',transaction_id) else jsonb_build_object('provider',provider,'connectionId',connection_id,'transactionId',transaction_id) end,'accountName',account_name,'date',receipt_date,'description',description,'customerId',customer_id,'metadata',metadata,'currency',currency,'amount',amount,'fee',fee,'net',net,'kind',kind,'observedAt',observed_at,'classification',classification,'target',case when resolved_type is not null then jsonb_strip_nulls(jsonb_build_object('type',resolved_type,'id',resolved_id)) end,'targetName',case resolved_type when 'employment' then (select m.legal_name from public.employment e left join public.employer m on m.id=e.employer where e.id=resolved_id and e."user"=p_user) when 'rental' then (select name from public.rental_income where id=resolved_id and "user"=p_user) else null end,'matchingRuleIds',coalesce(to_jsonb(rule_ids),'[]'::jsonb)) data from resolved r),
 totals as(select currency,coalesce(sum(amount) filter(where kind='income'),0) received,coalesce(-sum(amount) filter(where kind='refund'),0) refunds,coalesce(sum(fee),0)+coalesce(-sum(amount) filter(where kind='fee'),0) fees,coalesce(sum(net),0) net,count(*) count,count(*) filter(where classification='unassigned') unassigned,count(*) filter(where classification='ambiguous') ambiguous,count(*) filter(where amount is null or fee is null or net is null) unavailable from shaped where classification not in ('ignored','transfer') group by currency),
 page as(select * from shaped order by receipt_date desc,provider,connection_id,account_id,transaction_id limit p_limit offset (p_page-1)*p_limit)
 select jsonb_build_object('receipts',coalesce((select jsonb_agg(data order by receipt_date desc,provider,connection_id,account_id,transaction_id) from page),'[]'::jsonb),'pagination',jsonb_build_object('page',p_page,'limit',p_limit,'total',row_count,'hasMore',p_page::bigint*p_limit<row_count),'totals',coalesce((select jsonb_agg(to_jsonb(t) order by currency) from totals t),'[]'::jsonb),'filter',jsonb_build_object('from',p_from,'to',p_to,'provider',p_provider,'currency',p_currency,'mode',p_mode)) into result;
 return result;
end $$;



create function public.income_require_owner(p_user text) returns void language plpgsql security invoker set search_path='' as $$ begin
 if p_user is null or not exists(select 1 from public."User" where id=p_user) then raise exception using errcode='P0001',message='Income access is unavailable'; end if;
end $$;
create function public.income_validate_links() returns trigger language plpgsql security invoker set search_path='' as $$
declare v_account_id text; target_type text; target_id text; receipt_currency text; receipt_account text; begin
 -- Archiving changes lifecycle only, so unavailable old dependencies cannot trap records.
 if tg_op='UPDATE' and tg_table_name in ('employment','rental_income','income_rule') and to_jsonb(old)->>'deleted_at' is null and to_jsonb(new)->>'deleted_at' is not null and (to_jsonb(new)-'deleted_at'-'modified_at')=(to_jsonb(old)-'deleted_at'-'modified_at') then return new; end if;
 if tg_table_name='employment' then
  if new.employer is not null and not exists(select 1 from public.employer where id=new.employer and ("user"=new."user" or "user" is null) and deleted_at is null) then raise exception using errcode='P0001',message='Employer is unavailable'; end if;
  v_account_id:=new.linked_pay_account;
 elsif tg_table_name='rental_income' then
  if not exists(select 1 from public.property where id=new.property_id and "user"=new."user" and deleted_at is null and currency=new.currency) then raise exception using errcode='P0001',message='Property is unavailable or uses another currency'; end if;
  v_account_id:=new.linked_account;
 elsif tg_table_name in ('income_rule','income_assignment') then
  target_type:=new.target_type;target_id:=new.target_id;
  if target_type='employment' and not exists(select 1 from public.employment where id=target_id and "user"=new."user") or target_type='rental' and not exists(select 1 from public.rental_income where id=target_id and "user"=new."user") then raise exception using errcode='P0001',message='Income target is unavailable'; end if;
  if tg_table_name='income_rule' then
   if new.provider='stripe' then
    if new.connection_id is not null and not exists(select 1 from public.stripe_connection where id::text=new.connection_id and "user"=new."user") or new.account_id is not null and not exists(select 1 from public.stripe_connection c where c.account_id=new.account_id and "user"=new."user" and (new.connection_id is null or id::text=new.connection_id)) then raise exception using errcode='P0001',message='Provider scope is unavailable'; end if;
   else
    if new.connection_id is not null and not exists(select 1 from public.user_redbark where id=new.connection_id and "user"=new."user") then raise exception using errcode='P0001',message='Provider scope is unavailable'; end if;
    v_account_id:=new.account_id;
    if v_account_id is not null and not exists(select 1 from public.redbark_account a where a.id=v_account_id and "user"=new."user" and (new.connection_id is null or user_redbark_id=new.connection_id)) then raise exception using errcode='P0001',message='Provider scope is unavailable'; end if;
   end if;
  elsif new.provider='bank' then
   select upper(t.currency),t.account_id into receipt_currency,receipt_account from public.redbark_transaction t join public.redbark_account a on a.user_redbark_id=t.user_redbark_id and a.id=t.account_id join public.user_redbark u on u.id=a.user_redbark_id and u."user"=a."user" where t.user_redbark_id=new.connection_id and t.account_id=new.account_id and t.id=new.transaction_id and a."user"=new."user" and a.deleted_at is null and t.deleted_at is null and t.status='posted' and t.amount>0;
   if not found then raise exception using errcode='P0001',message='Receipt is unavailable'; end if;
  else
   select currency into receipt_currency from public.stripe_transaction where connection_id::text=new.connection_id and id=new.transaction_id and "user"=new."user" and status='available';
   if not found or new.account_id<>'' then raise exception using errcode='P0001',message='Receipt is unavailable'; end if;
  end if;
  if tg_table_name='income_assignment' and not public.income_target_accepts(new."user",target_type,target_id,new.provider,receipt_account,receipt_currency) then raise exception using errcode='P0001',message='Income target currency or account does not match the receipt'; end if;
 end if;
 if v_account_id is not null and not exists(select 1 from public.redbark_account a join public.user_redbark u on u.id=a.user_redbark_id and u."user"=a."user" where a.id=v_account_id and a."user"=new."user" and a.deleted_at is null) then raise exception using errcode='P0001',message='Bank account is unavailable'; end if;
 if v_account_id is not null then
  if tg_table_name='employment' then
   if not exists(select 1 from public.redbark_account where id=v_account_id and upper(currency)=new.pay_currency) then raise exception using errcode='P0001',message='Bank account uses another currency'; end if;
  elsif tg_table_name='rental_income' then
   if not exists(select 1 from public.redbark_account where id=v_account_id and upper(currency)=new.currency) then raise exception using errcode='P0001',message='Bank account uses another currency'; end if;
  end if;
 end if;
 return new;
end $$;
create trigger employment_income_links before insert or update on public.employment for each row execute function public.income_validate_links();
create trigger rental_income_links before insert or update on public.rental_income for each row execute function public.income_validate_links();
create trigger income_rule_links before insert or update on public.income_rule for each row execute function public.income_validate_links();
create trigger income_assignment_links before insert or update on public.income_assignment for each row execute function public.income_validate_links();

create function public.stripe_connect(p_user text,p_account_id text,p_name text,p_livemode boolean,p_encrypted_key text) returns uuid language plpgsql security invoker set search_path='' as $$
declare result_id uuid; begin
 perform public.income_require_owner(p_user);perform pg_advisory_xact_lock(hashtextextended('income:'||p_user,0));
 if p_encrypted_key is null or p_encrypted_key not like 'stash:v1:%' or length(p_encrypted_key)>8192 or p_livemode is null then raise exception using errcode='P0001',message='Stripe credential is invalid'; end if;
 insert into public.user_preferences("user",is_stripe_integration_enabled,stripe_api_key) values(p_user,true,p_encrypted_key) on conflict("user") do update set is_stripe_integration_enabled=true,stripe_api_key=excluded.stripe_api_key,modified_at=now();
 update public.stripe_connection set disabled_at=now(),lease_token=null,lease_until=null where "user"=p_user and (account_id<>p_account_id or livemode<>p_livemode);
 insert into public.stripe_connection("user",account_id,name,livemode) values(p_user,p_account_id,p_name,p_livemode) on conflict("user",account_id,livemode) do update set name=excluded.name,disabled_at=null,last_error_code=null,failure_count=0,next_sync_at=now(),lease_token=null,lease_until=null returning id into result_id;
 return result_id;
end $$;
create function public.stripe_authorize_attempt(p_user text) returns void language plpgsql security invoker set search_path='' as $$ begin
 perform public.income_require_owner(p_user);perform pg_advisory_xact_lock(hashtextextended('income:'||p_user,0));
 if (select count(*) from public.stripe_attempt where "user"=p_user and kind='authorize' and created_at>now()-interval '1 minute')>=5 then raise exception using errcode='P0001',message='Too many Stripe requests'; end if;
 delete from public.stripe_attempt where "user"=p_user and created_at<now()-interval '1 day';
 insert into public.stripe_attempt("user",kind) values(p_user,'authorize');
end $$;
create function public.stripe_request_sync(p_user text,p_connection uuid) returns void language plpgsql security invoker set search_path='' as $$ begin
 perform public.income_require_owner(p_user);perform pg_advisory_xact_lock(hashtextextended('income:'||p_user,0));
 if not exists(select 1 from public.stripe_connection where id=p_connection and "user"=p_user and disabled_at is null) then raise exception using errcode='P0001',message='Stripe connection is unavailable'; end if;
 if exists(select 1 from public.stripe_attempt where "user"=p_user and kind='sync' and created_at>now()-interval '1 minute') then return; end if;
 update public.stripe_connection set next_sync_at=least(next_sync_at,now()+interval '5 seconds') where id=p_connection and "user"=p_user and disabled_at is null and exists(select 1 from public.user_preferences where "user"=p_user and is_stripe_integration_enabled and stripe_api_key like 'stash:v1:%');
 if not found then raise exception using errcode='P0001',message='Stripe connection is unavailable'; end if;
 insert into public.stripe_attempt("user",kind) values(p_user,'sync');
end $$;
create function public.stripe_disconnect(p_user text,p_connection uuid) returns void language plpgsql security invoker set search_path='' as $$ begin
 perform public.income_require_owner(p_user);perform pg_advisory_xact_lock(hashtextextended('income:'||p_user,0));
 if not exists(select 1 from public.stripe_connection where id=p_connection and "user"=p_user) then raise exception using errcode='P0001',message='Stripe connection is unavailable'; end if;
 update public.user_preferences set is_stripe_integration_enabled=false,stripe_api_key=null,modified_at=now() where "user"=p_user;
 update public.stripe_connection set disabled_at=coalesce(disabled_at,now()),lease_token=null,lease_until=null where "user"=p_user;
end $$;
create function public.stripe_claim(p_limit integer default 5) returns jsonb language plpgsql security invoker set search_path='' as $$
declare connection public.stripe_connection; credential text; result jsonb:='[]'; begin
 if p_limit is null or p_limit<1 or p_limit>5 then raise exception using errcode='22023',message='Invalid Stripe claim limit'; end if;
 for connection in select c.* from public.stripe_connection c join public.user_preferences p on p."user"=c."user" where c.disabled_at is null and p.is_stripe_integration_enabled and p.stripe_api_key like 'stash:v1:%' and c.next_sync_at<=now() and (c.lease_until is null or c.lease_until<=now()) order by c.next_sync_at,c.id for update of c skip locked limit p_limit loop
  update public.stripe_connection set lease_token=gen_random_uuid(),lease_until=now()+interval '2 minutes',sync_until=coalesce(sync_until,floor(extract(epoch from now()))::bigint) where id=connection.id returning * into connection;
  select stripe_api_key into credential from public.user_preferences where "user"=connection."user";
  result:=result||jsonb_build_array(to_jsonb(connection)||jsonb_build_object('encrypted_key',credential));
 end loop;
 return result;
end $$;
create function public.stripe_cache_rows(p_connection uuid,p_lease uuid,p_transactions jsonb,p_pending_only boolean default false) returns void language plpgsql security invoker set search_path='' as $$
declare connection public.stripe_connection; item jsonb; pair record; begin
 select * into connection from public.stripe_connection where id=p_connection and lease_token=p_lease and lease_until>now() and disabled_at is null for update;
 if not found or not exists(select 1 from public.user_preferences where "user"=connection."user" and is_stripe_integration_enabled and stripe_api_key like 'stash:v1:%') then raise exception using errcode='P0001',message='Stripe sync lease is unavailable'; end if;
 if p_pending_only is null or p_transactions is null or jsonb_typeof(p_transactions)<>'array' or jsonb_array_length(p_transactions)>(case when p_pending_only then 1 else 200 end) or octet_length(p_transactions::text)>4194304 then raise exception using errcode='P0001',message='Stripe cache batch is invalid'; end if;
 for item in select value from jsonb_array_elements(p_transactions) loop
  if jsonb_typeof(item) is distinct from 'object' or jsonb_typeof(item->'metadata') is distinct from 'object' or (select count(*) from jsonb_each(item->'metadata'))>50 then raise exception using errcode='P0001',message='Stripe cache row is invalid'; end if;
  for pair in select * from jsonb_each(item->'metadata') loop
   if length(pair.key)>40 or jsonb_typeof(pair.value)<>'string' or length(pair.value#>>'{}')>500 then raise exception using errcode='P0001',message='Stripe metadata is invalid'; end if;
  end loop;
  if jsonb_typeof(item->'amount') is distinct from 'number' or jsonb_typeof(item->'fee') is distinct from 'number' or jsonb_typeof(item->'net') is distinct from 'number' or item->>'amount'!~'^-?[0-9]+$' or item->>'fee'!~'^-?[0-9]+$' or item->>'net'!~'^-?[0-9]+$' or item->>'date'!~'^\d{4}-\d{2}-\d{2}T' then raise exception using errcode='P0001',message='Stripe cache row is invalid'; end if;
  if p_pending_only and not exists(select 1 from public.stripe_transaction where connection_id=connection.id and "user"=connection."user" and id=item->>'id') then raise exception using errcode='P0001',message='Stripe pending receipt is unavailable'; end if;
  insert into public.stripe_transaction(connection_id,"user",id,date,amount,fee,net,currency,status,type,reporting_category,source_id,customer_id,description,metadata)
  values(connection.id,connection."user",item->>'id',(item->>'date')::timestamptz,(item->>'amount')::bigint,(item->>'fee')::bigint,(item->>'net')::bigint,upper(item->>'currency'),item->>'status',item->>'type',item->>'reporting_category',item->>'source_id',item->>'customer_id',item->>'description',item->'metadata')
  on conflict(connection_id,id) do update set date=excluded.date,amount=excluded.amount,fee=excluded.fee,net=excluded.net,currency=excluded.currency,status=excluded.status,type=excluded.type,reporting_category=excluded.reporting_category,source_id=excluded.source_id,customer_id=excluded.customer_id,description=excluded.description,metadata=excluded.metadata,observed_at=now() where not p_pending_only or stripe_transaction.status='pending';
 end loop;
end $$;
create function public.stripe_checkpoint(p_connection uuid,p_lease uuid,p_transactions jsonb,p_cursor text,p_complete boolean) returns void language plpgsql security invoker set search_path='' as $$ begin
 if p_complete is null or length(p_cursor)>128 or p_complete and p_cursor is not null or not p_complete and (p_cursor is null or length(p_cursor)=0) then raise exception using errcode='P0001',message='Stripe cache batch is invalid'; end if;
 perform public.stripe_cache_rows(p_connection,p_lease,p_transactions,false);
 update public.stripe_connection set sync_cursor=case when p_complete then null else p_cursor end,sync_from=case when p_complete then greatest(0,sync_until-604800) else sync_from end,sync_until=case when p_complete then null else sync_until end,next_sync_at=case when p_complete then now()+interval '1 hour' else now() end,lease_until=now()+interval '2 minutes',last_success_at=case when p_complete then now() else last_success_at end,last_error_code=null,failure_count=0 where id=p_connection and lease_token=p_lease;
end $$;
create function public.stripe_refresh_pending(p_connection uuid,p_lease uuid,p_transactions jsonb) returns void language plpgsql security invoker set search_path='' as $$ begin
 perform public.stripe_cache_rows(p_connection,p_lease,p_transactions,true);
end $$;
create function public.stripe_release(p_connection uuid,p_lease uuid) returns void language sql security invoker set search_path='' as $$
 update public.stripe_connection set lease_token=null,lease_until=null where id=p_connection and lease_token=p_lease and lease_until>now();
$$;
create function public.stripe_fail(p_connection uuid,p_lease uuid,p_code text) returns void language plpgsql security invoker set search_path='' as $$
declare safe_code text:=case when p_code in ('stripe_credentials','stripe_permissions','stripe_rate_limited','stripe_unavailable','stripe_invalid_response','stripe_timeout','stripe_sync_failed') then p_code else 'stripe_sync_failed' end; begin
 update public.stripe_connection set last_error_code=safe_code,failure_count=least(failure_count+1,1000000),next_sync_at=now()+make_interval(secs=>least(3600,60*power(2,least(failure_count,6)))::integer),lease_token=null,lease_until=null where id=p_connection and lease_token=p_lease and lease_until>now() and disabled_at is null;
 if not found then raise exception using errcode='P0001',message='Stripe sync lease is unavailable'; end if;
end $$;

-- Shared legacy employers are never mutated by an individual's employment edit.
create function public.income_save_employer(p_user text,p_data jsonb) returns text language plpgsql security invoker set search_path='' as $$
declare saved public.employer; result_id text; begin
 if p_data->>'legalName' is null or length(btrim(p_data->>'legalName')) not between 1 and 160 or length(p_data->>'domain')>253 or (p_data->>'abn' is not null and p_data->>'abn'!~'^\d{11}$') then raise exception using errcode='P0001',message='Employer details are invalid'; end if;
 if p_data->>'id' is not null then
  select * into saved from public.employer where id=p_data->>'id' and deleted_at is null and ("user"=p_user or "user" is null and exists(select 1 from public.employment where employer=income_save_employer.p_data->>'id' and "user"=p_user)) for update;
  if not found then raise exception using errcode='P0001',message='Employer is unavailable'; end if;
  if saved."user" is null then
   if saved.legal_name is not distinct from p_data->>'legalName' and saved.au_abn is not distinct from p_data->>'abn' and saved.domain is not distinct from p_data->>'domain' then return saved.id; end if;
  else
   update public.employer set legal_name=p_data->>'legalName',au_abn=p_data->>'abn',domain=p_data->>'domain',modified_at=now() where id=saved.id and "user"=p_user returning id into result_id;
   return result_id;
  end if;
 end if;
 insert into public.employer("user",legal_name,au_abn,domain) values(p_user,p_data->>'legalName',p_data->>'abn',p_data->>'domain') returning id into result_id;
 return result_id;
end $$;
create function public.income_checked_amount(p_value jsonb) returns numeric language plpgsql immutable security invoker set search_path='' as $$
declare value numeric; begin
 if p_value is null or p_value='null'::jsonb then return null; end if;
 if jsonb_typeof(p_value)<>'number' then raise exception using errcode='P0001',message='Income amount is invalid'; end if;
 value:=(p_value#>>'{}')::numeric;
 if value<0 or value>1000000000000 or value<>round(value,2) then raise exception using errcode='P0001',message='Income amount is invalid'; end if;
 return value;
end $$;
create function public.income_command(p_user text,p_command jsonb) returns jsonb language plpgsql security invoker set search_path='' as $$
declare action text:=p_command->>'action'; v_request uuid:=(p_command->>'requestId')::uuid; v_id text:=p_command->>'id'; saved_request public.income_request; data jsonb; result_id text; result jsonb; employer_id text; source jsonb; target jsonb; v_account text; begin
 perform public.income_require_owner(p_user);perform pg_advisory_xact_lock(hashtextextended('income:'||p_user,0));
 if v_request is null or jsonb_typeof(p_command)<>'object' then raise exception using errcode='P0001',message='Income request is invalid'; end if;
 select * into saved_request from public.income_request where "user"=p_user and request_id=v_request;
 if found then
  if saved_request.command<>p_command then raise exception using errcode='P0001',message='Income request key already used with different data'; end if;
  return saved_request.result;
 end if;
 if (select count(*) from public.income_request where "user"=p_user and created_at>now()-interval '1 minute')>=60 then raise exception using errcode='P0001',message='Too many income updates'; end if;
 if action in ('employment.create','employment.update') then
  data:=p_command->'employment';
  if action='employment.update' then
   perform 1 from public.employment where id=v_id and "user"=p_user and deleted_at is null for update;
   if not found then raise exception using errcode='P0001',message='Employment is unavailable'; end if;
  end if;
  employer_id:=public.income_save_employer(p_user,data->'employer');
  if action='employment.create' then
   insert into public.employment("user",employer,type,status,start_date,resign_date,end_date,annual_salary,net_pay,pay_currency,pay_frequency,pay_day_of_week,pay_day_of_month,pay_day_of_month_2,annual_bonus_amount,annual_bonus_percent,annual_bonus_pay_frequency,au_super_percent,au_tax_no_taxfree_threshold,linked_pay_account)
   values(p_user,employer_id,(data->>'type')::public.employment_type,(data->>'status')::public.employment_status,(data->>'startDate')::date,(data->>'resignDate')::date,(data->>'endDate')::date,public.income_checked_amount(data->'annualSalary'),public.income_checked_amount(data->'netPay'),data->>'currency',(data->>'payFrequency')::public.salary_frequency,(data->>'payDayOfWeek')::smallint,(data->>'payDayOfMonth')::smallint,(data->>'secondPayDayOfMonth')::smallint,public.income_checked_amount(data->'annualBonusAmount'),(data->>'annualBonusPercent')::real,(data->>'bonusFrequency')::public.money_frequency,(data->>'superPercent')::real,not (data->>'claimTaxFreeThreshold')::boolean,data->>'linkedAccountId') returning id into result_id;
  else
   update public.employment set employer=employer_id,type=(data->>'type')::public.employment_type,status=(data->>'status')::public.employment_status,start_date=(data->>'startDate')::date,resign_date=(data->>'resignDate')::date,end_date=(data->>'endDate')::date,annual_salary=public.income_checked_amount(data->'annualSalary'),net_pay=public.income_checked_amount(data->'netPay'),pay_currency=data->>'currency',pay_frequency=(data->>'payFrequency')::public.salary_frequency,pay_day_of_week=(data->>'payDayOfWeek')::smallint,pay_day_of_month=(data->>'payDayOfMonth')::smallint,pay_day_of_month_2=(data->>'secondPayDayOfMonth')::smallint,annual_bonus_amount=public.income_checked_amount(data->'annualBonusAmount'),annual_bonus_percent=(data->>'annualBonusPercent')::real,annual_bonus_pay_frequency=(data->>'bonusFrequency')::public.money_frequency,au_super_percent=(data->>'superPercent')::real,au_tax_no_taxfree_threshold=not (data->>'claimTaxFreeThreshold')::boolean,linked_pay_account=data->>'linkedAccountId',modified_at=now() where id=v_id and "user"=p_user returning id into result_id;
  end if;
 elsif action='employment.archive' then update public.employment set deleted_at=now() where id=v_id and "user"=p_user and deleted_at is null returning id into result_id;
 elsif action in ('rental.create','rental.update') then
  data:=p_command->'rental';
  if action='rental.create' then insert into public.rental_income("user",name,property_id,amount,currency,frequency,start_date,end_date,next_due,linked_account) values(p_user,data->>'name',data->>'propertyId',public.income_checked_amount(data->'amount'),data->>'currency',data->>'frequency',(data->>'startDate')::date,(data->>'endDate')::date,(data->>'nextDue')::date,data->>'linkedAccountId') returning id into result_id;
  else update public.rental_income set name=data->>'name',property_id=data->>'propertyId',amount=public.income_checked_amount(data->'amount'),currency=data->>'currency',frequency=data->>'frequency',start_date=(data->>'startDate')::date,end_date=(data->>'endDate')::date,next_due=(data->>'nextDue')::date,linked_account=data->>'linkedAccountId' where id=v_id and "user"=p_user and deleted_at is null returning id into result_id; end if;
 elsif action='rental.archive' then update public.rental_income set deleted_at=now() where id=v_id and "user"=p_user and deleted_at is null returning id into result_id;
 elsif action in ('rule.create','rule.update') then
  data:=p_command->'rule';
  if action='rule.create' then
   if (select count(*) from public.income_rule where "user"=p_user and deleted_at is null)>=200 then raise exception using errcode='P0001',message='Archive an income rule before creating another'; end if;
   insert into public.income_rule("user",name,provider,field,metadata_key,match,pattern,connection_id,account_id,target_type,target_id,enabled) values(p_user,data->>'name',data->>'provider',data->>'field',data->>'metadataKey',data->>'match',data->>'pattern',data->>'connectionId',data->>'accountId',data->'target'->>'type',data->'target'->>'id',(data->>'enabled')::boolean) returning id into result_id;
  else update public.income_rule set name=data->>'name',provider=data->>'provider',field=data->>'field',metadata_key=data->>'metadataKey',match=data->>'match',pattern=data->>'pattern',connection_id=data->>'connectionId',account_id=data->>'accountId',target_type=data->'target'->>'type',target_id=data->'target'->>'id',enabled=(data->>'enabled')::boolean where id=v_id and "user"=p_user and deleted_at is null returning id into result_id; end if;
 elsif action='rule.archive' then update public.income_rule set deleted_at=now() where id=v_id and "user"=p_user and deleted_at is null returning id into result_id;
 elsif action in ('receipt.assign','receipt.clear') then
  source:=p_command->'source';target:=p_command->'target';v_account:=coalesce(source->>'accountId','');
  -- Validate source ownership on clears too; removal must never turn a foreign receipt into an apparent success.
  if source->>'provider'='bank' then
   if not exists(select 1 from public.redbark_transaction t join public.redbark_account a on a.user_redbark_id=t.user_redbark_id and a.id=t.account_id join public.user_redbark u on u.id=a.user_redbark_id and u."user"=a."user" where a."user"=p_user and t.user_redbark_id=source->>'connectionId' and t.account_id=v_account and t.id=source->>'transactionId' and t.deleted_at is null and a.deleted_at is null and t.status='posted' and t.amount>0) then raise exception using errcode='P0001',message='Receipt is unavailable'; end if;
  elsif source->>'provider'='stripe' then
   if not exists(select 1 from public.stripe_transaction where "user"=p_user and connection_id::text=source->>'connectionId' and id=source->>'transactionId' and status='available') or v_account<>'' then raise exception using errcode='P0001',message='Receipt is unavailable'; end if;
  else raise exception using errcode='P0001',message='Receipt is unavailable'; end if;
  if action='receipt.assign' then
   insert into public.income_assignment("user",provider,connection_id,account_id,transaction_id,target_type,target_id) values(p_user,source->>'provider',source->>'connectionId',v_account,source->>'transactionId',target->>'type',target->>'id') on conflict("user",provider,connection_id,account_id,transaction_id) do update set target_type=excluded.target_type,target_id=excluded.target_id,updated_at=now();
  else delete from public.income_assignment where "user"=p_user and provider=source->>'provider' and connection_id=source->>'connectionId' and account_id=v_account and transaction_id=source->>'transactionId'; end if;
  result_id:=source->>'transactionId';
 elsif action='preference.weekStart' then
  if (p_command->>'startOfWeek')::integer not between 0 and 6 then raise exception using errcode='P0001',message='Week start is invalid'; end if;
  insert into public.user_preferences("user",start_of_week) values(p_user,(p_command->>'startOfWeek')::smallint) on conflict("user") do update set start_of_week=excluded.start_of_week,modified_at=now(); result_id:=p_user;
 else raise exception using errcode='P0001',message='Income action is invalid';
 end if;
 if result_id is null then raise exception using errcode='P0001',message='Income record is unavailable'; end if;
 result:=jsonb_build_object('success',true,'id',result_id);
 insert into public.income_request("user",request_id,command,result) values(p_user,v_request,p_command,result);
 return result;
end $$;

create view public.income_employment_dto with(security_invoker=true) as
 select e."user",e.id,e.deleted_at,jsonb_build_object('id',e.id,'employerId',e.employer,'employerName',m.legal_name,'employer',case when m.id is not null then jsonb_build_object('id',m.id,'legalName',coalesce(m.legal_name,'Employer'),'abn',m.au_abn,'domain',m.domain,'shared',m."user" is null) end,'type',e.type,'status',e.status,'startDate',e.start_date,'resignDate',e.resign_date,'endDate',e.end_date,'annualSalary',e.annual_salary,'netPay',e.net_pay,'currency',upper(e.pay_currency),'payFrequency',e.pay_frequency,'payDayOfWeek',e.pay_day_of_week,'payDayOfMonth',e.pay_day_of_month,'secondPayDayOfMonth',e.pay_day_of_month_2,'annualBonusAmount',e.annual_bonus_amount,'annualBonusPercent',e.annual_bonus_percent,'bonusFrequency',e.annual_bonus_pay_frequency,'superPercent',e.au_super_percent,'claimTaxFreeThreshold',not e.au_tax_no_taxfree_threshold,'linkedAccountId',e.linked_pay_account) data from public.employment e left join public.employer m on m.id=e.employer and (m."user"=e."user" or m."user" is null);
create view public.income_employer_dto with(security_invoker=true) as
 select "user",id,jsonb_build_object('id',id,'legalName',coalesce(legal_name,'Employer'),'abn',au_abn,'domain',domain,'shared',false) data from public.employer where "user" is not null and deleted_at is null
 union select e."user",m.id,jsonb_build_object('id',m.id,'legalName',coalesce(m.legal_name,'Employer'),'abn',m.au_abn,'domain',m.domain,'shared',true) from public.employer m join public.employment e on e.employer=m.id where m."user" is null and m.deleted_at is null and e.deleted_at is null;
create view public.income_rental_dto with(security_invoker=true) as select r."user",r.id,r.deleted_at,jsonb_build_object('id',r.id,'name',r.name,'propertyId',r.property_id,'propertyName',coalesce(p.name,'Property'),'amount',r.amount,'currency',r.currency,'frequency',r.frequency,'startDate',r.start_date,'endDate',r.end_date,'nextDue',r.next_due,'linkedAccountId',r.linked_account) data from public.rental_income r join public.property p on p.id=r.property_id and p."user"=r."user";
create view public.income_rule_dto with(security_invoker=true) as select "user",id,jsonb_build_object('id',id,'name',name,'provider',provider,'field',field,'metadataKey',metadata_key,'match',match,'pattern',pattern,'connectionId',connection_id,'accountId',account_id,'target',jsonb_strip_nulls(jsonb_build_object('type',target_type,'id',target_id)),'enabled',enabled) data from public.income_rule where deleted_at is null;
create view public.income_account_dto with(security_invoker=true) as select a."user",a.id,a.deleted_at,jsonb_build_object('id',a.id,'connectionId',a.user_redbark_id,'name',coalesce(a.name,'Bank account'),'currency',upper(coalesce(a.currency,'UNKNOWN'))) data from public.redbark_account a join public.user_redbark u on u.id=a.user_redbark_id and u."user"=a."user";
create view public.income_property_dto with(security_invoker=true) as select "user",id,deleted_at,jsonb_build_object('id',id,'name',coalesce(name,'Property'),'currency',currency) data from public.property;
create view public.income_stripe_dto with(security_invoker=true) as select "user",id::text id,jsonb_build_object('id',id,'accountId',account_id,'name',name,'livemode',livemode,'disabledAt',disabled_at,'lastSuccessAt',last_success_at,'lastErrorCode',last_error_code,'failureCount',failure_count,'nextSyncAt',next_sync_at,'syncing',coalesce(lease_until>now(),false)) data from public.stripe_connection;
create function public.income_state(p_user text,p_page integer default 1,p_limit integer default 100) returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare item record; rows jsonb; total bigint; result jsonb:='{}'; pagination jsonb:='{}'; preferences jsonb; predicate text; v_references jsonb:='{}'; reference_jobs jsonb; reference_rentals jsonb; begin
 perform public.income_require_owner(p_user);
 if p_page is null or p_limit is null or p_page<1 or p_page>100000 or p_limit<1 or p_limit>200 then raise exception using errcode='P0001',message='Income pagination is invalid'; end if;
 for item in select * from (values('employments','income_employment_dto'),('employers','income_employer_dto'),('rentals','income_rental_dto'),('rules','income_rule_dto'),('accounts','income_account_dto'),('properties','income_property_dto'),('stripeConnections','income_stripe_dto')) collections(key,relation) loop
  predicate:=case when item.key in ('employments','rentals','accounts','properties') then ' and deleted_at is null' else '' end;
  execute format('select count(*) from public.%I where "user"=$1%s',item.relation,predicate) into total using p_user;
  execute format('select coalesce(jsonb_agg(data order by id desc),''[]''::jsonb) from (select id,data from public.%I where "user"=$1%s order by id desc limit $2 offset $3) page',item.relation,predicate) into rows using p_user,p_limit,(p_page-1)*p_limit;
  result:=result||jsonb_build_object(item.key,rows);pagination:=pagination||jsonb_build_object(item.key,jsonb_build_object('page',p_page,'limit',p_limit,'total',total,'hasMore',p_page::bigint*p_limit<total));
 end loop;
 -- Supplemental references are bounded by the current pages (at most 200 per config list).
 -- They retain selected names/IDs when a destination falls outside its options page.
 select coalesce(jsonb_agg(data order by id),'[]') into reference_jobs from public.income_employment_dto where "user"=p_user and id in(select r->'target'->>'id' from jsonb_array_elements(result->'rules') r where r->'target'->>'type'='employment');
 select coalesce(jsonb_agg(data order by id),'[]') into reference_rentals from public.income_rental_dto where "user"=p_user and id in(select r->'target'->>'id' from jsonb_array_elements(result->'rules') r where r->'target'->>'type'='rental');
 v_references:=jsonb_build_object('employments',reference_jobs,'rentals',reference_rentals);
 select coalesce(jsonb_agg(data),'[]') into rows from (select distinct e->'employer' data from jsonb_array_elements((result->'employments')||reference_jobs) e where e->'employer' is distinct from 'null'::jsonb) employers;
 v_references:=v_references||jsonb_build_object('employers',rows);
 select coalesce(jsonb_agg(data order by id),'[]') into rows from public.income_account_dto where "user"=p_user and id in(
  select e->>'linkedAccountId' from jsonb_array_elements((result->'employments')||reference_jobs||(result->'rentals')||reference_rentals) e
  union select r->>'accountId' from jsonb_array_elements(result->'rules') r where r->>'provider'='bank');
 v_references:=v_references||jsonb_build_object('accounts',rows);
 select coalesce(jsonb_agg(data order by id),'[]') into rows from public.income_property_dto where "user"=p_user and id in(select r->>'propertyId' from jsonb_array_elements((result->'rentals')||reference_rentals) r);
 v_references:=v_references||jsonb_build_object('properties',rows);
 select coalesce(jsonb_agg(data order by id),'[]') into rows from public.income_stripe_dto where "user"=p_user and (id in(select r->>'connectionId' from jsonb_array_elements(result->'rules') r where r->>'provider'='stripe') or data->>'accountId' in(select r->>'accountId' from jsonb_array_elements(result->'rules') r where r->>'provider'='stripe'));
 v_references:=v_references||jsonb_build_object('stripeConnections',rows);
 select jsonb_build_object('startOfWeek',start_of_week,'stripeEnabled',is_stripe_integration_enabled,'stripeHasKey',coalesce(length(stripe_api_key)>0,false)) into preferences from public.user_preferences where "user"=p_user;
 return result||jsonb_build_object('pagination',pagination,'references',v_references,'preferences',coalesce(preferences,'{"startOfWeek":0,"stripeEnabled":false,"stripeHasKey":false}'::jsonb));
end $$;

-- New functions have no PUBLIC defaults, including internal owner/cache helpers.
do $$ declare object record; begin
 for object in select p.oid::regprocedure signature from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in ('income_require_owner','income_checked_amount','stripe_major','income_validate_links','income_target_accepts','income_save_employer','income_command','income_state','income_receipt_date','income_candidates','income_receipts','stripe_authorize_attempt','stripe_connect','stripe_request_sync','stripe_disconnect','stripe_claim','stripe_cache_rows','stripe_checkpoint','stripe_refresh_pending','stripe_release','stripe_fail') loop
  execute format('revoke all on function %s from public,anon,authenticated',object.signature);execute format('grant execute on function %s to service_role',object.signature);
 end loop;
 for object in select c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='v' and c.relname in ('income_employment_dto','income_employer_dto','income_rental_dto','income_rule_dto','income_account_dto','income_property_dto','income_stripe_dto') loop
  execute format('revoke all on public.%I from public,anon,authenticated',object.relname);execute format('grant select on public.%I to service_role',object.relname);
 end loop;
end $$;
