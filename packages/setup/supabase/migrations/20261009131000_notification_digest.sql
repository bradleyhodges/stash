-- Resolve transaction classification exactly as the cached ledger does: manual
-- annotation, then the first matching rule, then the provider category.
create function public.notification_spending(p_user text,p_from date,p_to date)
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
  and r.direction in ('any','expense') and strpos(lower(coalesce(m.merchant_name,t.merchant_name,'')||' '||coalesce(t.description,'')),lower(r.pattern))>0
  order by r.created_at,r.id limit 1) r on true
 where t.deleted_at is null and t.status='posted' and t.amount<0
 and t.date>=(p_from-1)::text and t.date<(p_to+2)::text
 and public.income_receipt_date(t.date) between p_from and p_to
 and not coalesce(n.is_transfer,r.is_transfer,c.name ~* 'transfer',false);
$$;

create function public.notification_digest(p_user text,p_month date) returns jsonb
language plpgsql stable security invoker set search_path='' as $$
declare v_end date; v_prior date; result jsonb; begin
 if p_month is null or not isfinite(p_month) or p_month<>date_trunc('month',p_month)::date or p_month<'2000-01-01' or p_month>current_date then
  raise exception 'Invalid digest month' using errcode='22023'; end if;
 v_end:=(p_month+interval '1 month')::date-1; v_prior:=(p_month-interval '1 month')::date;
 if (select count(*) from (select 1 from public.notification_spending(p_user,v_prior,v_end) limit 50001) bounded)>50000 then
  raise exception 'Digest transaction limit exceeded' using errcode='P0001'; end if;
 with spending as materialized(select * from public.notification_spending(p_user,v_prior,v_end)),
 current_spend as (select * from spending where day>=p_month and currency='AUD' and amount is not null),
 opening as (select * from public.wealth_snapshot where "user"=p_user and currency='AUD' and date=p_month-1 order by created_at desc limit 1),
 closing as (select * from public.wealth_snapshot where "user"=p_user and currency='AUD' and date between p_month and v_end order by date desc,created_at desc limit 1)
 select jsonb_build_object(
  'month',p_month,'end',v_end,'currency','AUD',
  'spend',coalesce((select sum(amount) from current_spend),0),
  'previousSpend',coalesce((select sum(amount) from spending where day<p_month and currency='AUD' and amount is not null),0),
  'count',(select count(*) from current_spend),
  'excludedCurrencies',coalesce((select jsonb_agg(distinct currency) from spending where day>=p_month and currency<>'AUD'),'[]'::jsonb),
  'unknownAmounts',(select count(*) from spending where day>=p_month and amount is null),
  'accountCount',(select count(*) from public.redbark_account a join public.user_redbark u on u.id=a.user_redbark_id and u."user"=p_user where a."user"=p_user and a.deleted_at is null),
  'observedAt',(select max(observed_at) from spending where day>=p_month),
  'opening',(select jsonb_build_object('date',date,'value',assets+super-liabilities,'incomplete',incomplete,'excludedCurrencies',excluded_currencies) from opening),
  'closing',(select jsonb_build_object('date',date,'value',assets+super-liabilities,'incomplete',incomplete,'excludedCurrencies',excluded_currencies) from closing),
  'categories',coalesce((select jsonb_agg(jsonb_build_object('name',category,'amount',amount) order by amount desc,category) from (select category,sum(amount) amount from current_spend group by category order by amount desc,category limit 3) x),'[]'::jsonb),
  'merchants',coalesce((select jsonb_agg(jsonb_build_object('name',merchant,'amount',amount) order by amount desc,merchant) from (select merchant,sum(amount) amount from current_spend group by merchant order by amount desc,merchant limit 3) x),'[]'::jsonb),
  'purchases',coalesce((select jsonb_agg(jsonb_build_object('name',merchant,'amount',amount,'date',day) order by amount desc,day,merchant) from (select * from current_spend order by amount desc,day,merchant limit 3) x),'[]'::jsonb)
 ) into result;
 return result;
end $$;

create function public.notification_schedule_claim() returns setof public.notification_preference
language sql security invoker set search_path='' as $$
 update public.notification_preference set next_scan_at=now()+interval '1 hour'
 where "user" in (select "user" from public.notification_preference where next_scan_at<=now() order by next_scan_at,"user" limit 1 for update skip locked)
 returning *;
$$;
-- Historical receipts have a fixed Perth reporting day, shared with Income.
create function public.notification_large_purchases(p_user text,p_day date,p_threshold numeric) returns jsonb
language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('count',count(*),'amount',coalesce(sum(amount),0)) from public.notification_spending(p_user,p_day,p_day) where currency='AUD' and amount>=p_threshold;
$$;
do $$ declare f record; begin
 for f in select oid::regprocedure signature from pg_proc where pronamespace='public'::regnamespace
 and proname in ('notification_spending','notification_digest','notification_schedule_claim','notification_large_purchases') loop
  execute format('revoke all on function %s from public,anon,authenticated',f.signature);
  execute format('grant execute on function %s to service_role',f.signature);
 end loop;
end $$;
