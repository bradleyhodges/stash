-- Choose the authority for each linked loan explicitly. Provider money stays in the cache.
alter table public.liability add column balance_source text not null default 'manual' check(balance_source in ('manual','bank'));
alter table public.liability add constraint liability_bank_source_link check(balance_source='manual' or linked_account is not null);
create or replace function public.wealth_save_liability(p_user text,p_data jsonb,p_id text default null) returns text language plpgsql security invoker set search_path='' as $$
declare result_id text; existing public.liability; source text:=coalesce(p_data->>'balanceSource','manual'); begin
 perform pg_advisory_xact_lock(hashtextextended('wealth:'||p_user,0));
 if source not in ('manual','bank') then raise exception using errcode='P0001',message='Invalid balance source'; end if;
 if source='bank' and p_data->>'linkedAccountId' is null then raise exception using errcode='P0001',message='Choose a bank account for automatic balances'; end if;
 if p_data->>'linkedAccountId' is not null then
  if not exists(select 1 from public.wealth_account_dto where "user"=p_user and id=p_data->>'linkedAccountId' and data->>'currency'=p_data->>'currency') then raise exception using errcode='P0001',message='Linked account is unavailable or uses another currency'; end if;
  if exists(select 1 from public.liability where "user"=p_user and deleted_at is null and linked_account=p_data->>'linkedAccountId' and id is distinct from p_id) then raise exception using errcode='P0001',message='This bank account is already linked to a liability'; end if;
 end if;
 if p_id is not null then
  select * into existing from public.liability where id=p_id and "user"=p_user and deleted_at is null for update;
  if not found then raise exception using errcode='P0001',message='Record is unavailable'; end if;
  if exists(select 1 from public.wealth_liability_payment where "user"=p_user and liability_id=p_id) and (
   p_data->>'currency'<>existing.currency or (p_data->>'currentBalance')::numeric<>coalesce(existing.current_balance,existing.start_balance::numeric) or (p_data->>'startBalance')::numeric<>coalesce(existing.wealth_start_balance,existing.start_balance::numeric)) then
   raise exception using errcode='P0001',message='Balances and currency cannot change after payments; record a payment instead';
  end if;
  if p_data->>'currency'<>existing.currency and (exists(select 1 from public.property where "user"=p_user and p_id=any(array[loan1_linked_liability,loan2_linked_liability,loan3_linked_liability,loan4_linked_liability])) or exists(select 1 from public.vehicle where "user"=p_user and loan_linked_liability=p_id) or exists(select 1 from public.wealth_other_asset where "user"=p_user and linked_liability=p_id)) then
   raise exception using errcode='P0001',message='Currency cannot change while linked to an asset';
  end if;
  update public.liability set name=p_data->>'name',wealth_type=p_data->>'type',currency=p_data->>'currency',wealth_start_balance=(p_data->>'startBalance')::numeric,current_balance=(p_data->>'currentBalance')::numeric,wealth_interest_rate=(p_data->>'interestRate')::numeric,wealth_minimum_payment=(p_data->>'minimumPayment')::numeric,balance_source=source,wealth_frequency=p_data->>'frequency',linked_account=p_data->>'linkedAccountId',modified_at=now() where id=p_id and "user"=p_user returning id into result_id;
 else
  insert into public.liability("user",name,type,start_balance,wealth_type,currency,wealth_start_balance,current_balance,wealth_interest_rate,wealth_minimum_payment,wealth_frequency,linked_account,balance_source)
  values(p_user,p_data->>'name',(case p_data->>'type' when 'vehicle' then 'car' when 'credit' then 'credit_card' when 'mortgage' then 'loan' when 'personal' then 'loan' else 'other' end)::public.liability_type,(p_data->>'startBalance')::real,p_data->>'type',p_data->>'currency',(p_data->>'startBalance')::numeric,(p_data->>'currentBalance')::numeric,(p_data->>'interestRate')::numeric,(p_data->>'minimumPayment')::numeric,p_data->>'frequency',p_data->>'linkedAccountId',source) returning id into result_id;
 end if;
 return result_id;
end $$;
create or replace view public.wealth_liability_dto with(security_invoker=true) as
 select d."user",d.id,d.data || jsonb_build_object(
  'balanceSource',l.balance_source,
  'effectiveBalance',case when l.balance_source='bank' then case when a.data->>'balance' is not null and a.data->>'currency'=l.currency then greatest(-(a.data->>'balance')::numeric,0) end else (d.data->>'currentBalance')::numeric end,
  'bankCredit',case when l.balance_source='bank' and a.data->>'currency'=l.currency then greatest((a.data->>'balance')::numeric,0) else 0 end,
  'bankFreshness',a.data->>'freshness','bankObservedAt',a.data->>'observedAt') data
 from ( select "user",id,jsonb_build_object('id',id,'name',coalesce(name,'Liability'),'type',coalesce(wealth_type,case type::text when 'car' then 'vehicle' when 'credit_card' then 'credit' when 'loan' then 'personal' else 'other' end),'currency',currency,'startBalance',coalesce(wealth_start_balance,start_balance::numeric),'currentBalance',coalesce(current_balance,start_balance::numeric),'interestRate',coalesce(wealth_interest_rate,interest_rate_annum::numeric,0),'minimumPayment',coalesce(wealth_minimum_payment,min_payment_amount::numeric,0),'frequency',coalesce(wealth_frequency,case min_payment_freq::text when 'annum' then 'year' when 'week' then 'week' when 'fortnight' then 'fortnight' else 'month' end),'linkedAccountId',linked_account) data from public.liability where deleted_at is null) d join public.liability l on l.id=d.id and l."user"=d."user"
 left join public.wealth_account_dto a on a.id=l.linked_account and a."user"=l."user";
create or replace function public.wealth_summary(p_user text) returns jsonb language sql stable security invoker set search_path='' as $$
 with asset_rows as (select data from public.wealth_asset_dto where "user"=p_user),
 liability_rows as (select data from public.wealth_liability_dto where "user"=p_user),
 accounts as (select data from public.wealth_account_dto a where "user"=p_user and not exists(select 1 from public.liability l where l."user"=p_user and l.deleted_at is null and l.linked_account=a.id)),
 bank as(select coalesce(sum(greatest((data->>'balance')::numeric,0)) filter(where data->>'currency'='AUD'),0) assets,coalesce(sum(greatest(-(data->>'balance')::numeric,0)) filter(where data->>'currency'='AUD'),0) debts,count(*) filter(where data->>'balance' is null) missing from accounts),
 totals as(select
  coalesce((select sum((data->>'currentValue')::numeric) from asset_rows where data->>'currency'='AUD'),0)+(select assets from bank)+coalesce((select sum((data->>'bankCredit')::numeric) from liability_rows where data->>'currency'='AUD'),0)+coalesce((select sum(units*current_price) from public.wealth_holding where "user"=p_user and currency='AUD'),0) assets,
  coalesce((select sum((data->>'effectiveBalance')::numeric) from liability_rows where data->>'currency'='AUD'),0)+(select debts from bank) liabilities,
  coalesce((select sum(balance) from public.wealth_super_account where "user"=p_user and currency='AUD'),0) super,
  coalesce((select sum((data->>'currentValue')::numeric) from asset_rows where data->>'currency'='AUD' and data->>'kind'<>'vehicle' and not (data->>'isPrimaryResidence')::boolean),0)+(select assets from bank)+coalesce((select sum((data->>'bankCredit')::numeric) from liability_rows where data->>'currency'='AUD'),0)+coalesce((select sum(units*current_price) from public.wealth_holding where "user"=p_user and currency='AUD'),0) investable),
 excluded as(select coalesce(jsonb_agg(distinct currency order by currency),'[]') currencies from (
  select data->>'currency' currency from asset_rows union all select data->>'currency' from liability_rows union all select data->>'currency' from accounts union all select currency from public.wealth_holding where "user"=p_user union all select currency from public.wealth_super_account where "user"=p_user) c where currency<>'AUD'),
 flags as(select exists(select 1 from liability_rows where data->>'effectiveBalance' is null or (data->>'balanceSource'='bank' and (data->>'bankFreshness' in ('stale','unavailable') or data->>'bankObservedAt' is null or (data->>'bankObservedAt')::timestamptz<now()-interval '48 hours'))) or (select missing>0 from bank) or exists(select 1 from asset_rows where data->>'valuationDate' is null or (data->>'valuationDate')::date<current_date-90) or exists(select 1 from accounts where data->>'freshness' in ('stale','unavailable') or data->>'observedAt' is null or (data->>'observedAt')::timestamptz<now()-interval '48 hours') or exists(select 1 from public.wealth_holding where "user"=p_user and units>0 and (price_date is null or price_date<current_date-7)) or exists(select 1 from public.wealth_super_account where "user"=p_user and balance_date<current_date-90) incomplete)
 select jsonb_build_object('assets',assets,'liabilities',liabilities,'super',super,'netWorth',assets+super-liabilities,'investable',investable,'excludedCurrencies',currencies,'incomplete',incomplete,'missingBalances',(select missing from bank)+(select count(*) from liability_rows where data->>'effectiveBalance' is null)) from totals cross join excluded cross join flags;
$$;
create or replace function public.wealth_command(p_user text,p_command jsonb) returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 action text:=p_command->>'action'; v_request_id uuid:=(p_command->>'requestId')::uuid;
 existing_request public.wealth_request; result jsonb; result_id text; record_id text:=p_command->>'id';
 data jsonb; asset_kind text; relation text; links text[]:='{}'; linked text; old_currency text; old_value numeric; old_date date;
 debt public.liability; holding public.wealth_holding; super_account public.wealth_super_account; summary jsonb; v_units numeric; amount numeric; principal numeric; command_date date;
begin
 if p_user is null or not exists(select 1 from public."User" where id=p_user) then raise exception using errcode='P0001',message='Unauthorised'; end if;
 if v_request_id is null or jsonb_typeof(p_command)<>'object' then raise exception using errcode='P0001',message='Invalid request'; end if;
 -- Serialise each user's mutations, including request retries and holdings created by symbol.
 perform pg_advisory_xact_lock(hashtextextended('wealth:'||p_user,0));
 select * into existing_request from public.wealth_request where "user"=p_user and wealth_request.request_id=v_request_id;
 if found then
  if existing_request.command<>p_command then raise exception using errcode='P0001',message='Request key was already used with different data'; end if;
  return existing_request.result;
 end if;
 if (select count(*) from public.wealth_request where "user"=p_user and created_at>now()-interval '1 minute')>=60 then raise exception using errcode='P0001',message='Too many updates; wait a minute and try again'; end if;

 -- Reject precision loss before domains/casts can round values or alter oversell checks.
 if action in ('investment.trade','investment.price') and (scale((p_command->>'price')::numeric)>8 or (action='investment.trade' and scale((p_command->>'units')::numeric)>8)) then raise exception using errcode='P0001',message='Use at most eight decimal places'; end if;
 if action in ('liability.create','liability.update') then
  result_id:=public.wealth_save_liability(p_user,p_command->'liability',case when action='liability.update' then record_id else null end);
 elsif action='liability.archive' then
  if exists(select 1 from public.property where "user"=p_user and deleted_at is null and record_id=any(array[loan1_linked_liability,loan2_linked_liability,loan3_linked_liability,loan4_linked_liability])) or exists(select 1 from public.vehicle where "user"=p_user and deleted_at is null and loan_linked_liability=record_id) or exists(select 1 from public.wealth_other_asset where "user"=p_user and deleted_at is null and linked_liability=record_id) then raise exception using errcode='P0001',message='Unlink this liability from its assets before archiving'; end if;
  update public.liability set deleted_at=now() where id=record_id and "user"=p_user and deleted_at is null returning id into result_id;
 elsif action='liability.payment' then
  select * into debt from public.liability where id=record_id and "user"=p_user and deleted_at is null for update;
  if not found then raise exception using errcode='P0001',message='Record is unavailable'; end if;
  if debt.balance_source='bank' then raise exception using errcode='P0001',message='Bank balances already include payments; view the linked account activity'; end if;
  principal:=(p_command->>'principal')::public.wealth_money; command_date:=(p_command->>'date')::date;
  if principal>coalesce(debt.current_balance,debt.start_balance::numeric) then raise exception using errcode='P0001',message='Principal exceeds the remaining balance'; end if;
  if command_date<coalesce((select max(date) from public.wealth_liability_payment where "user"=p_user and liability_id=record_id),'-infinity'::date) then raise exception using errcode='P0001',message='Payment date precedes a recorded payment'; end if;
  insert into public.wealth_liability_payment("user",liability_id,principal,interest,fees,date) values(p_user,record_id,principal,(p_command->>'interest')::numeric,(p_command->>'fees')::numeric,command_date) returning id into result_id;
  update public.liability set current_balance=coalesce(current_balance,start_balance::numeric)-principal,modified_at=now() where id=record_id and "user"=p_user;
 elsif action in ('asset.create','asset.update','asset.archive','asset.value') then
  data:=p_command->'asset'; asset_kind:=coalesce(data->>'kind',p_command->>'kind');
  relation:=case asset_kind when 'property' then 'property' when 'vehicle' then 'vehicle' when 'other' then 'wealth_other_asset' end;
  if relation is null then raise exception using errcode='P0001',message='Invalid asset kind'; end if;
  if action<>'asset.create' then
   execute format('select currency,%s,valuation_date from public.%I where id=$1 and "user"=$2 and deleted_at is null for update',case when asset_kind='other' then 'current_value' else 'coalesce(wealth_current_value,current_value::numeric)' end,relation) into old_currency,old_value,old_date using record_id,p_user;
   if old_currency is null then raise exception using errcode='P0001',message='Record is unavailable'; end if;
  end if;
  if action='asset.archive' then
   execute format('update public.%I set deleted_at=now() where id=$1 and "user"=$2 returning id',relation) into result_id using record_id,p_user;
  elsif action='asset.value' then
   command_date:=(p_command->>'date')::date;
   if command_date<coalesce(old_date,'-infinity'::date) then raise exception using errcode='P0001',message='Valuation date precedes the current valuation'; end if;
   insert into public.wealth_valuation("user",asset_id,kind,value,date) values(p_user,record_id,asset_kind,(p_command->>'value')::numeric,command_date) returning id into result_id;
   execute format('update public.%I set %s=$3,valuation_date=$4 where id=$1 and "user"=$2',relation,case when asset_kind='other' then 'current_value' else 'wealth_current_value' end) using record_id,p_user,(p_command->>'value')::numeric,command_date;
  else
   if action='asset.update' then
    if exists(select 1 from public.wealth_valuation where "user"=p_user and kind=asset_kind and asset_id=record_id) and (old_currency<>data->>'currency' or old_value<>(data->>'currentValue')::numeric or old_date is distinct from (data->>'valuationDate')::date) then raise exception using errcode='P0001',message='Recorded values and currency cannot change; add a valuation instead'; end if;
    select coalesce(array_agg(value),'{}') into links from jsonb_array_elements_text(p_command->'liabilityIds');
   elsif p_command->'finance'->>'mode'='new' then
    links:=array[public.wealth_save_liability(p_user,p_command->'finance'->'liability')];
   elsif p_command->'finance'->>'mode'='existing' then
    select coalesce(array_agg(value),'{}') into links from jsonb_array_elements_text(p_command->'finance'->'liabilityIds');
   elsif p_command->'finance'->>'mode'<>'outright' then raise exception using errcode='P0001',message='Invalid finance mode'; end if;
   if cardinality(links)>(case when asset_kind='property' then 4 else 1 end) then raise exception using errcode='P0001',message='Too many linked liabilities'; end if;
   foreach linked in array links loop
    if not exists(select 1 from public.liability where "user"=p_user and id=linked and deleted_at is null and currency=data->>'currency') then raise exception using errcode='P0001',message='Linked record is unavailable or uses another currency'; end if;
   end loop;
   if action='asset.create' then
    if asset_kind='property' then
     insert into public.property("user",name,purchase_value,current_value,wealth_purchase_value,wealth_current_value,currency,valuation_date,is_primary_residence,loan1_linked_liability,loan2_linked_liability,loan3_linked_liability,loan4_linked_liability) values(p_user,data->>'name',(data->>'purchaseValue')::real,(data->>'currentValue')::real,(data->>'purchaseValue')::numeric,(data->>'currentValue')::numeric,data->>'currency',(data->>'valuationDate')::date,(data->>'isPrimaryResidence')::boolean,links[1],links[2],links[3],links[4]) returning id into result_id;
    elsif asset_kind='vehicle' then
     insert into public.vehicle("user",name,purchase_value,current_value,wealth_purchase_value,wealth_current_value,currency,valuation_date,loan_linked_liability) values(p_user,data->>'name',(data->>'purchaseValue')::real,(data->>'currentValue')::real,(data->>'purchaseValue')::numeric,(data->>'currentValue')::numeric,data->>'currency',(data->>'valuationDate')::date,links[1]) returning id into result_id;
    else
     insert into public.wealth_other_asset("user",name,purchase_value,current_value,currency,valuation_date,linked_liability) values(p_user,data->>'name',(data->>'purchaseValue')::numeric,(data->>'currentValue')::numeric,data->>'currency',(data->>'valuationDate')::date,links[1]) returning id into result_id;
    end if;
    if data->>'valuationDate' is not null then insert into public.wealth_valuation("user",asset_id,kind,value,date) values(p_user,result_id,asset_kind,(data->>'currentValue')::numeric,(data->>'valuationDate')::date); end if;
   elsif asset_kind='property' then
    update public.property set name=data->>'name',wealth_purchase_value=(data->>'purchaseValue')::numeric,wealth_current_value=(data->>'currentValue')::numeric,currency=data->>'currency',valuation_date=(data->>'valuationDate')::date,is_primary_residence=(data->>'isPrimaryResidence')::boolean,loan1_linked_liability=links[1],loan2_linked_liability=links[2],loan3_linked_liability=links[3],loan4_linked_liability=links[4],modified_at=now() where id=record_id and "user"=p_user returning id into result_id;
   elsif asset_kind='vehicle' then
    update public.vehicle set name=data->>'name',wealth_purchase_value=(data->>'purchaseValue')::numeric,wealth_current_value=(data->>'currentValue')::numeric,currency=data->>'currency',valuation_date=(data->>'valuationDate')::date,loan_linked_liability=links[1],modified_at=now() where id=record_id and "user"=p_user returning id into result_id;
   else
    update public.wealth_other_asset set name=data->>'name',purchase_value=(data->>'purchaseValue')::numeric,current_value=(data->>'currentValue')::numeric,currency=data->>'currency',valuation_date=(data->>'valuationDate')::date,linked_liability=links[1] where id=record_id and "user"=p_user returning id into result_id;
   end if;
  end if;
 elsif action in ('budget.create','budget.update','budget.archive') then
  data:=p_command->'budget';
  if action='budget.create' then insert into public.wealth_budget("user",name,direction,amount,currency,frequency,next_due) values(p_user,data->>'name',data->>'direction',(data->>'amount')::numeric,data->>'currency',data->>'frequency',(data->>'nextDue')::date) returning id into result_id;
  elsif action='budget.update' then update public.wealth_budget set name=data->>'name',direction=data->>'direction',amount=(data->>'amount')::numeric,currency=data->>'currency',frequency=data->>'frequency',next_due=(data->>'nextDue')::date where id=record_id and "user"=p_user and deleted_at is null returning id into result_id;
  else update public.wealth_budget set deleted_at=now() where id=record_id and "user"=p_user and deleted_at is null returning id into result_id; end if;
 elsif action='investment.trade' then
  if p_command->>'holdingId' is not null then select * into holding from public.wealth_holding where id=p_command->>'holdingId' and "user"=p_user for update;
   if not found then raise exception using errcode='P0001',message='Record is unavailable'; end if;
  else
   select * into holding from public.wealth_holding where "user"=p_user and symbol=p_command->>'symbol' and type=p_command->>'type' and currency=p_command->>'currency' for update;
   if not found then
    if p_command->>'side'<>'buy' then raise exception using errcode='P0001',message='Buy units before recording a sale'; end if;
    insert into public.wealth_holding("user",symbol,name,type,currency,current_price,price_date) values(p_user,p_command->>'symbol',p_command->>'name',p_command->>'type',p_command->>'currency',(p_command->>'price')::numeric,(p_command->>'date')::date) returning * into holding;
   end if;
  end if;
  if holding.currency<>p_command->>'currency' or holding.type<>p_command->>'type' or holding.symbol<>p_command->>'symbol' then raise exception using errcode='P0001',message='Trade details must match the holding'; end if;
  v_units:=(p_command->>'units')::public.wealth_precision; command_date:=(p_command->>'date')::date;
  if v_units<=0 or p_command->>'side' not in ('buy','sell') then raise exception using errcode='P0001',message='Invalid trade'; end if;
  if command_date<coalesce((select max(date) from public.wealth_trade where "user"=p_user and holding_id=holding.id),'-infinity'::date) then raise exception using errcode='P0001',message='Trade date precedes a recorded trade'; end if;
  if p_command->>'side'='sell' and v_units>holding.units then raise exception using errcode='P0001',message='Sale exceeds the units held'; end if;
  insert into public.wealth_trade("user",holding_id,side,units,price,fees,date) values(p_user,holding.id,p_command->>'side',v_units,(p_command->>'price')::numeric,(p_command->>'fees')::numeric,command_date) returning id into result_id;
  update public.wealth_holding set units=wealth_holding.units+case when p_command->>'side'='buy' then v_units else -v_units end where id=holding.id and "user"=p_user;
 elsif action='investment.price' then
  command_date:=(p_command->>'date')::date;
  update public.wealth_holding set current_price=(p_command->>'price')::numeric,price_date=command_date where id=record_id and "user"=p_user and (price_date is null or price_date<=command_date) returning id into result_id;
 elsif action='investment.dividend' then
  if not exists(select 1 from public.wealth_holding where id=p_command->>'holdingId' and "user"=p_user) then raise exception using errcode='P0001',message='Record is unavailable'; end if;
  insert into public.wealth_dividend("user",holding_id,amount,franking,withheld,date) values(p_user,p_command->>'holdingId',(p_command->>'amount')::numeric,(p_command->>'franking')::numeric,(p_command->>'withheld')::numeric,(p_command->>'date')::date) returning id into result_id;
 elsif action in ('super.create','super.update') then
  data:=p_command->'account';
  if action='super.create' then insert into public.wealth_super_account("user",name,currency,balance,balance_date) values(p_user,data->>'name',data->>'currency',(data->>'balance')::numeric,(data->>'balanceDate')::date) returning id into result_id;
  else
   select * into super_account from public.wealth_super_account where id=record_id and "user"=p_user for update;
   if not found then raise exception using errcode='P0001',message='Record is unavailable'; end if;
   if exists(select 1 from public.wealth_super_contribution where "user"=p_user and account_id=record_id) and data->>'currency'<>super_account.currency then raise exception using errcode='P0001',message='Currency cannot change after contributions'; end if;
   if (data->>'balanceDate')::date<super_account.balance_date then raise exception using errcode='P0001',message='Balance date precedes the current balance'; end if;
   update public.wealth_super_account set name=data->>'name',currency=data->>'currency',balance=(data->>'balance')::numeric,balance_date=(data->>'balanceDate')::date where id=record_id and "user"=p_user returning id into result_id;
  end if;
 elsif action='super.contribution' then
  select * into super_account from public.wealth_super_account where id=p_command->>'accountId' and "user"=p_user for update;
  if not found then raise exception using errcode='P0001',message='Record is unavailable'; end if;
  command_date:=(p_command->>'date')::date;
  insert into public.wealth_super_contribution("user",account_id,type,amount,tax,date) values(p_user,super_account.id,p_command->>'type',(p_command->>'amount')::numeric,(p_command->>'tax')::numeric,command_date) returning id into result_id;
 elsif action in ('goal.create','goal.update','goal.archive') then
  data:=p_command->'goal';
  if action='goal.create' then insert into public.wealth_goal("user",name,currency,target_amount,saved_amount,target_date) values(p_user,data->>'name',data->>'currency',(data->>'targetAmount')::numeric,(data->>'savedAmount')::numeric,(data->>'targetDate')::date) returning id into result_id;
  elsif action='goal.update' then update public.wealth_goal set name=data->>'name',currency=data->>'currency',target_amount=(data->>'targetAmount')::numeric,saved_amount=(data->>'savedAmount')::numeric,target_date=(data->>'targetDate')::date where id=record_id and "user"=p_user and deleted_at is null returning id into result_id;
  else update public.wealth_goal set deleted_at=now() where id=record_id and "user"=p_user and deleted_at is null returning id into result_id; end if;
 elsif action='planning.save' then
  data:=p_command->'settings';
  insert into public.wealth_planning("user",annual_income,annual_expenses,retirement_age,current_age,expected_return,inflation,withdrawal_rate,include_super) values(p_user,(data->>'annualIncome')::numeric,(data->>'annualExpenses')::numeric,(data->>'retirementAge')::integer,(data->>'currentAge')::integer,(data->>'expectedReturn')::numeric,(data->>'inflation')::numeric,(data->>'withdrawalRate')::numeric,(data->>'includeSuper')::boolean)
  on conflict("user") do update set annual_income=excluded.annual_income,annual_expenses=excluded.annual_expenses,retirement_age=excluded.retirement_age,current_age=excluded.current_age,expected_return=excluded.expected_return,inflation=excluded.inflation,withdrawal_rate=excluded.withdrawal_rate,include_super=excluded.include_super,updated_at=now(); result_id:=p_user;
 elsif action='snapshot.create' then
  -- A current snapshot must never be labelled as a historical portfolio.
  command_date:=(p_command->>'date')::date;
  if command_date<>(now() at time zone 'Australia/Perth')::date then raise exception using errcode='P0001',message='Current snapshots must use today'; end if;
  summary:=public.wealth_summary(p_user);
  insert into public.wealth_snapshot("user",date,assets,liabilities,super,excluded_currencies,incomplete) values(p_user,command_date,(summary->>'assets')::numeric,(summary->>'liabilities')::numeric,(summary->>'super')::numeric,array(select jsonb_array_elements_text(summary->'excludedCurrencies')),(summary->>'incomplete')::boolean)
  on conflict("user",date,currency) do update set assets=excluded.assets,liabilities=excluded.liabilities,super=excluded.super,excluded_currencies=excluded.excluded_currencies,incomplete=excluded.incomplete returning id into result_id;
 else raise exception using errcode='P0001',message='Unknown financial action';
 end if;
 if result_id is null then raise exception using errcode='P0001',message='Record is unavailable or date precedes the current record'; end if;
 result:=jsonb_build_object('success',true,'id',result_id);
 insert into public.wealth_request("user",request_id,command,result) values(p_user,v_request_id,p_command,result);
 return result;
end $$;
