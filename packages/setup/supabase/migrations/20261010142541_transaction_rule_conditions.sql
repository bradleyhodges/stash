-- OR between groups, AND within each group. NULL retains single-pattern rules.
set local lock_timeout='5s';
set local statement_timeout='15s';
alter table public.transaction_rule add column conditions jsonb;

-- Keep historical PostgreSQL character bounds while permitting a single supplementary
-- character accepted by the application's two-UTF-16-unit minimum. Explicit groups
-- retain the stricter 160-UTF-16-unit maximum below; existing legacy rows remain valid.
alter table public.transaction_rule drop constraint transaction_rule_pattern_check;
alter table public.transaction_rule add constraint transaction_rule_pattern_check check (
 length(pattern) between 1 and 160 and (length(pattern)>=2 or ascii(pattern)>65535)
);

create function public.transaction_rule_conditions_valid(p_conditions jsonb)
returns boolean language plpgsql immutable parallel safe security invoker set search_path='' as $$
declare
 condition_group jsonb; phrase_json jsonb; phrase text; phrase_length integer; total integer:=0;
 whitespace constant text:=U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF';
begin
 if p_conditions is null or jsonb_typeof(p_conditions)<>'array' then return false; end if;
 if jsonb_array_length(p_conditions) not between 1 and 20 then return false; end if;
 for condition_group in select value from jsonb_array_elements(p_conditions) loop
  if jsonb_typeof(condition_group)<>'array' then return false; end if;
  if jsonb_array_length(condition_group) not between 1 and 20 then return false; end if;
  total:=total+jsonb_array_length(condition_group);
  if total>20 then return false; end if;
  for phrase_json in select value from jsonb_array_elements(condition_group) loop
   if jsonb_typeof(phrase_json)<>'string' then return false; end if;
   phrase:=btrim(phrase_json#>>'{}',whitespace);
   -- Match JavaScript/Zod string lengths, including supplementary Unicode characters.
   phrase_length:=length(phrase)+length(regexp_replace(phrase,U&'[^\+010000-\+10FFFF]','','g'));
   if phrase_length not between 2 and 160 then return false; end if;
  end loop;
 end loop;
 return true;
end $$;

alter table public.transaction_rule add constraint transaction_rule_conditions_check check (
 conditions is null or conditions='null'::jsonb or (
  public.transaction_rule_conditions_valid(conditions)
  and pattern=conditions#>>'{0,0}'
 )
);

create function public.transaction_rule_matches(p_text text,p_pattern text,p_conditions jsonb)
returns boolean language plpgsql immutable parallel safe security invoker set search_path='' as $$
declare
 condition_group jsonb; haystack text:=lower(coalesce(p_text,''));
 whitespace constant text:=U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF';
begin
 if p_conditions is null or p_conditions='null'::jsonb then
  return coalesce(length(p_pattern)>0 and strpos(haystack,lower(p_pattern))>0,false);
 end if;
 -- Validate the entire payload before matching any group: malformed alternatives fail closed.
 if not public.transaction_rule_conditions_valid(p_conditions) then return false; end if;
 for condition_group in select value from jsonb_array_elements(p_conditions) loop
  if not exists (
   select 1 from jsonb_array_elements_text(condition_group) phrase(value)
   where strpos(haystack,lower(btrim(phrase.value,whitespace)))=0
  ) then return true; end if;
 end loop;
 return false;
end $$;

revoke all on function public.transaction_rule_conditions_valid(jsonb),public.transaction_rule_matches(text,text,jsonb) from public,anon,authenticated;
grant execute on function public.transaction_rule_conditions_valid(jsonb),public.transaction_rule_matches(text,text,jsonb) to service_role;

create or replace function public.income_candidates(p_user text,p_from date,p_to date,p_provider text,p_currency text,p_mode text) returns table(
 provider text,connection_id text,account_id text,transaction_id text,provider_account text,account_name text,receipt_date date,description text,customer_id text,metadata jsonb,currency text,amount numeric,fee numeric,net numeric,kind text,observed_at timestamptz
) language sql stable security invoker set search_path='' as $$
 select 'bank',t.user_redbark_id,t.account_id,t.id,t.account_id,coalesce(a.name,'Bank account'),public.income_receipt_date(t.date),coalesce(t.description,''),null::text,'{}'::jsonb,upper(coalesce(t.currency,'UNKNOWN')),public.wealth_bank_major(t.amount,t.currency),0::numeric,public.wealth_bank_major(t.amount,t.currency),'income',t.observed_at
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

-- Resolve transaction classification exactly as the cached ledger does: manual
-- annotation, then the first matching rule, then the provider category.
create or replace function public.notification_spending(p_user text,p_from date,p_to date)
returns table(day date,amount numeric,currency text,merchant text,category text,observed_at timestamptz)
language sql stable security invoker set search_path='' as $$
 select public.income_receipt_date(t.date),-public.wealth_bank_major(t.amount,t.currency),upper(coalesce(t.currency,'UNKNOWN')),
 left(coalesce(nullif(m.merchant_name,''),nullif(t.merchant_name,''),nullif(t.description,''),'Unknown merchant'),160),
 left(coalesce(n.category,r.category,c.name,'Uncategorised'),100),t.observed_at
 from public.redbark_transaction t
 join public.redbark_account a on a.user_redbark_id=t.user_redbark_id and a.id=t.account_id and a."user"=p_user and a.deleted_at is null
 join public.user_redbark u on u.id=a.user_redbark_id and u."user"=p_user
 left join public.transaction_annotation n on n."user"=p_user and n.user_redbark_id=t.user_redbark_id and n.account_id=t.account_id and n.transaction_id=t.id
 left join public.redbark_category c on c.user_redbark_id=t.user_redbark_id and c.id=t.category_id and c.deleted_at is null
 left join public.merchant m on m.id=t.merchant_id
 left join lateral(select r.category,r.is_transfer from public.transaction_rule r where r."user"=p_user and r.enabled
  and r.direction in ('any','expense') and public.transaction_rule_matches(coalesce(m.merchant_name,t.merchant_name,'')||' '||coalesce(t.description,''),r.pattern,r.conditions)
  order by r.created_at,r.id limit 1) r on true
 where t.deleted_at is null and t.status='posted' and t.amount<0
 and t.date>=(p_from-1)::text and t.date<(p_to+2)::text
 and public.income_receipt_date(t.date) between p_from and p_to
 and not coalesce(n.is_transfer,r.is_transfer,c.name ~* 'transfer',false);
$$;


-- Legacy callers replace the complete predicate with their supplied pattern.
create or replace function public.stash_save_rule(p_user text,p_id uuid,p_name text,p_pattern text,p_category text,p_direction text,p_transfer boolean,p_enabled boolean)
returns void language plpgsql security invoker set search_path='' as $$
begin
 perform 1 from public."User" where id=p_user for update;
 if not found then raise exception 'User not found' using errcode='P0002'; end if;
 if exists(select 1 from public.transaction_rule where id=p_id and "user"<>p_user) then raise exception 'Rule not found' using errcode='P0002'; end if;
 if not exists(select 1 from public.transaction_rule where id=p_id) and (select count(*) from public.transaction_rule where "user"=p_user)>=100 then raise exception 'Rule limit reached' using errcode='22023'; end if;
 insert into public.transaction_rule(id,"user",name,pattern,category,direction,is_transfer,enabled)
 values(p_id,p_user,p_name,p_pattern,p_category,p_direction,p_transfer,p_enabled)
 on conflict(id) do update set name=excluded.name,pattern=excluded.pattern,conditions=null,category=excluded.category,direction=excluded.direction,is_transfer=excluded.is_transfer,enabled=excluded.enabled where transaction_rule."user"=p_user;
 if not found then raise exception 'Rule not found' using errcode='P0002'; end if;
end $$;
revoke all on function public.stash_save_rule(text,uuid,text,text,text,text,boolean,boolean) from public,anon,authenticated;
grant execute on function public.stash_save_rule(text,uuid,text,text,text,text,boolean,boolean) to service_role;

