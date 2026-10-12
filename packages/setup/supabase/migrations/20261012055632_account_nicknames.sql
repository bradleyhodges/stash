set local lock_timeout='5s';
set local statement_timeout='15s';

-- Nicknames belong to the user; the provider projection explicitly updates only bank fields.
alter table public.redbark_account add column nickname text;
alter table public.redbark_account add constraint redbark_account_nickname_check check (
 nickname is null or (
  nickname=btrim(nickname,U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF')
  and length(nickname)+length(regexp_replace(nickname,U&'[^\+010000-\+10FFFF]','','g')) between 1 and 80
 )
);
comment on column public.redbark_account.nickname is 'Optional user-chosen account label; provider sync preserves this separately from name.';

-- Preserve the existing invoker security and grants for compatibility readers.
create or replace view public.bank_account_dto with(security_invoker=true) as
 select a."user",a.id,jsonb_build_object(
  'id',a.id,'name',coalesce(a.nickname,a.name,'Bank account'),
  'nickname',a.nickname,'bankName',coalesce(a.name,'Bank account'),
  'type',coalesce(a.type,'unknown'),'currency',upper(coalesce(b.currency,a.currency,'UNKNOWN')),
  'balance',public.wealth_bank_major(b.current_amount,coalesce(b.currency,a.currency)),
  'institution',a.institution_name,'freshness',b.freshness,'observedAt',b.observed_at
 ) as data
 from public.redbark_account a
 join public.user_redbark u on u.id=a.user_redbark_id and u."user"=a."user"
 left join public.redbark_balance b on b.user_redbark_id=u.id and b.account_id=a.id and b.deleted_at is null
 where a.deleted_at is null;

create or replace view public.income_account_dto with(security_invoker=true) as
 select a."user",a.id,a.deleted_at,jsonb_build_object(
  'id',a.id,'connectionId',a.user_redbark_id,'name',coalesce(a.nickname,a.name,'Bank account'),
  'currency',upper(coalesce(a.currency,'UNKNOWN'))
 ) as data
 from public.redbark_account a
 join public.user_redbark u on u.id=a.user_redbark_id and u."user"=a."user";

create or replace function public.income_candidates(p_user text,p_from date,p_to date,p_provider text,p_currency text,p_mode text) returns table(
 provider text,connection_id text,account_id text,transaction_id text,provider_account text,account_name text,receipt_date date,description text,customer_id text,metadata jsonb,currency text,amount numeric,fee numeric,net numeric,kind text,observed_at timestamptz
) language sql stable security invoker set search_path='' as $$
 select 'bank',t.user_redbark_id,t.account_id,t.id,t.account_id,coalesce(a.nickname,a.name,'Bank account'),public.income_receipt_date(t.date),coalesce(t.description,''),null::text,'{}'::jsonb,upper(coalesce(t.currency,'UNKNOWN')),public.wealth_bank_major(t.amount,t.currency),0::numeric,public.wealth_bank_major(t.amount,t.currency),'income',t.observed_at
 from public.redbark_transaction t join public.redbark_account a on a.user_redbark_id=t.user_redbark_id and a.id=t.account_id and a."user"=p_user join public.user_redbark u on u.id=a.user_redbark_id and u."user"=p_user
 left join public.transaction_annotation annotation on annotation."user"=p_user and annotation.user_redbark_id=t.user_redbark_id and annotation.account_id=t.account_id and annotation.transaction_id=t.id
 left join public.redbark_category category on category.user_redbark_id=t.user_redbark_id and category.id=t.category_id and category.deleted_at is null
 left join public.merchant merchant on merchant.id=t.merchant_id
 left join lateral(select r.is_transfer from public.transaction_rule r where r."user"=p_user and r.enabled and public.transaction_rule_matches(coalesce(merchant.merchant_name,t.merchant_name,'')||' '||coalesce(t.description,''),r.pattern,r.conditions) and (r.direction='any' or r.direction='income' and public.wealth_bank_major(t.amount,t.currency)>0) order by r.created_at,r.id limit 1) matched_rule on true
 where p_provider='bank' and t.deleted_at is null and a.deleted_at is null and t.status='posted' and t.amount>0 and t.date>=(p_from-1)::text and t.date<(p_to+2)::text and public.income_receipt_date(t.date) between p_from and p_to and (p_currency is null or upper(t.currency)=p_currency)
 and not coalesce(annotation.is_transfer,matched_rule.is_transfer,category.name ~* 'transfer',false)
 union all
 select 'stripe',t.connection_id::text,'',t.id,c.account_id,c.name,(t.date at time zone 'Australia/Perth')::date,t.description,t.customer_id,t.metadata,t.currency,public.stripe_major(t.amount,t.currency),public.stripe_major(t.fee,t.currency),public.stripe_major(t.net,t.currency),case when t.type='stripe_fee' then 'fee' when t.amount<0 then 'refund' else 'income' end,t.observed_at
 from public.stripe_transaction t join public.stripe_connection c on c.id=t.connection_id and c."user"=p_user and c.livemode=(p_mode='live')
 where p_provider='stripe' and t."user"=p_user and t.status='available' and t.date>=p_from::timestamp at time zone 'Australia/Perth' and t.date<(p_to+1)::timestamp at time zone 'Australia/Perth' and (p_currency is null or t.currency=p_currency)
 and (t.type in ('charge','payment') and t.amount>0 or t.type in ('refund','payment_refund','payment_failure_refund','payment_reversal','stripe_fee') and t.amount<0);
$$;
