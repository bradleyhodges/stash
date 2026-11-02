-- Existing plans were calculated exclusively in AUD. Preserve that denomination
-- regardless of the installation's current default, including restored records.
ALTER TABLE stash.budget_allocation
    ADD COLUMN currency text NOT NULL DEFAULT 'AUD'
        CHECK (currency ~ '^[A-Z]{3}$');

-- Each currency has its own savings choices and unallocated remainder.
DROP INDEX stash.budget_allocation_preset;
CREATE UNIQUE INDEX budget_allocation_preset
    ON stash.budget_allocation ("user", currency, preset)
    WHERE preset <> 'custom' AND deleted_at IS NULL;
DROP INDEX stash.budget_allocation_remainder;
CREATE UNIQUE INDEX budget_allocation_remainder
    ON stash.budget_allocation ("user", currency)
    WHERE mode = 'remainder' AND enabled AND deleted_at IS NULL;

ALTER TABLE stash.wealth_planning
    ADD COLUMN currency text NOT NULL DEFAULT 'AUD'
        CHECK (currency ~ '^[A-Z]{3}$');
ALTER TABLE stash.wealth_planning DROP CONSTRAINT wealth_planning_pkey;
ALTER TABLE stash.wealth_planning
    ADD CONSTRAINT wealth_planning_pkey PRIMARY KEY ("user", currency);

-- Legacy SQL clients retain their AUD-only contract. Application repositories
-- select an explicit currency and use the new composite planning key.

CREATE OR REPLACE FUNCTION stash.wealth_command(p_user text, p_command jsonb) RETURNS jsonb
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $_$
declare
 action text:=p_command->>'action'; v_request_id uuid:=(p_command->>'requestId')::uuid;
 existing_request stash.wealth_request; result jsonb; result_id text; record_id text:=p_command->>'id';
 data jsonb; asset_kind text; relation text; links text[]:='{}'; linked text; old_currency text; old_value numeric; old_date date;
 debt stash.liability; saved_holding stash.holding; saved_super_account stash.super_account; summary jsonb; v_units numeric; amount numeric; principal numeric; command_date date;
begin
 if p_user is null or not exists(select 1 from stash."user" where id=p_user) then raise exception using errcode='P0001',message='Unauthorised'; end if;
 if v_request_id is null or jsonb_typeof(p_command)<>'object' then raise exception using errcode='P0001',message='Invalid request'; end if;
 -- Serialise each user's mutations, including request retries and holdings created by symbol.
 perform pg_advisory_xact_lock(hashtextextended('wealth:'||p_user,0));
 select * into existing_request from stash.wealth_request where "user"=p_user and wealth_request.request_id=v_request_id;
 if found then
  if existing_request.command<>p_command then raise exception using errcode='P0001',message='Request key was already used with different data'; end if;
  return existing_request.result;
 end if;
 if (select count(*) from stash.wealth_request where "user"=p_user and created_at>now()-interval '1 minute')>=60 then raise exception using errcode='P0001',message='Too many updates; wait a minute and try again'; end if;

 -- Reject precision loss before domains/casts can round values or alter oversell checks.
 if action in ('investment.trade','investment.price') and (scale((p_command->>'price')::numeric)>8 or (action='investment.trade' and scale((p_command->>'units')::numeric)>8)) then raise exception using errcode='P0001',message='Use at most eight decimal places'; end if;
 if action in ('liability.create','liability.update') then
  result_id:=stash.wealth_save_liability(p_user,p_command->'liability',case when action='liability.update' then record_id else null end);
 elsif action='liability.archive' then
  if exists(select 1 from stash.property where "user"=p_user and deleted_at is null and record_id=any(array[loan1_linked_liability,loan2_linked_liability,loan3_linked_liability,loan4_linked_liability])) or exists(select 1 from stash.vehicle where "user"=p_user and deleted_at is null and loan_linked_liability=record_id) or exists(select 1 from stash.other_asset where "user"=p_user and deleted_at is null and linked_liability=record_id) then raise exception using errcode='P0001',message='Unlink this liability from its assets before archiving'; end if;
  update stash.liability set deleted_at=now() where id=record_id and "user"=p_user and deleted_at is null returning id into result_id;
 elsif action='liability.payment' then
  select * into debt from stash.liability where id=record_id and "user"=p_user and deleted_at is null for update;
  if not found then raise exception using errcode='P0001',message='Record is unavailable'; end if;
  if debt.balance_source='bank' then raise exception using errcode='P0001',message='Bank balances already include payments; view the linked account activity'; end if;
  principal:=(p_command->>'principal')::stash.wealth_money; command_date:=(p_command->>'date')::date;
  if principal>coalesce(debt.current_balance,debt.start_balance::numeric) then raise exception using errcode='P0001',message='Principal exceeds the remaining balance'; end if;
  if command_date<coalesce((select max(date) from stash.liability_payment where "user"=p_user and liability_id=record_id),'-infinity'::date) then raise exception using errcode='P0001',message='Payment date precedes a recorded payment'; end if;
  insert into stash.liability_payment("user",liability_id,principal,interest,fees,date) values(p_user,record_id,principal,(p_command->>'interest')::numeric,(p_command->>'fees')::numeric,command_date) returning id into result_id;
  update stash.liability set current_balance=coalesce(current_balance,start_balance::numeric)-principal,modified_at=now() where id=record_id and "user"=p_user;
 elsif action in ('asset.create','asset.update','asset.archive','asset.value') then
  data:=p_command->'asset'; asset_kind:=coalesce(data->>'kind',p_command->>'kind');
  relation:=case asset_kind when 'property' then 'property' when 'vehicle' then 'vehicle' when 'other' then 'other_asset' end;
  if relation is null then raise exception using errcode='P0001',message='Invalid asset kind'; end if;
  if action<>'asset.create' then
   execute format('select currency,%s,valuation_date from stash.%I where id=$1 and "user"=$2 and deleted_at is null for update',case when asset_kind='other' then 'current_value' else 'coalesce(wealth_current_value,current_value::numeric)' end,relation) into old_currency,old_value,old_date using record_id,p_user;
   if old_currency is null then raise exception using errcode='P0001',message='Record is unavailable'; end if;
  end if;
  if action='asset.archive' then
   execute format('update stash.%I set deleted_at=now() where id=$1 and "user"=$2 returning id',relation) into result_id using record_id,p_user;
  elsif action='asset.value' then
   command_date:=(p_command->>'date')::date;
   if command_date<coalesce(old_date,'-infinity'::date) then raise exception using errcode='P0001',message='Valuation date precedes the current valuation'; end if;
   insert into stash.asset_valuation("user",asset_id,kind,value,date) values(p_user,record_id,asset_kind,(p_command->>'value')::numeric,command_date) returning id into result_id;
   execute format('update stash.%I set %s=$3,valuation_date=$4 where id=$1 and "user"=$2',relation,case when asset_kind='other' then 'current_value' else 'wealth_current_value' end) using record_id,p_user,(p_command->>'value')::numeric,command_date;
  else
   if action='asset.update' then
    if exists(select 1 from stash.asset_valuation where "user"=p_user and kind=asset_kind and asset_id=record_id) and (old_currency<>data->>'currency' or old_value<>(data->>'currentValue')::numeric or old_date is distinct from (data->>'valuationDate')::date) then raise exception using errcode='P0001',message='Recorded values and currency cannot change; add a valuation instead'; end if;
    select coalesce(array_agg(value),'{}') into links from jsonb_array_elements_text(p_command->'liabilityIds');
   elsif p_command->'finance'->>'mode'='new' then
    links:=array[stash.wealth_save_liability(p_user,p_command->'finance'->'liability')];
   elsif p_command->'finance'->>'mode'='existing' then
    select coalesce(array_agg(value),'{}') into links from jsonb_array_elements_text(p_command->'finance'->'liabilityIds');
   elsif p_command->'finance'->>'mode'<>'outright' then raise exception using errcode='P0001',message='Invalid finance mode'; end if;
   if cardinality(links)>(case when asset_kind='property' then 4 else 1 end) then raise exception using errcode='P0001',message='Too many linked liabilities'; end if;
   foreach linked in array links loop
    if not exists(select 1 from stash.liability where "user"=p_user and id=linked and deleted_at is null and currency=data->>'currency') then raise exception using errcode='P0001',message='Linked record is unavailable or uses another currency'; end if;
   end loop;
   if action='asset.create' then
    if asset_kind='property' then
     insert into stash.property("user",name,purchase_value,current_value,wealth_purchase_value,wealth_current_value,currency,valuation_date,is_primary_residence,loan1_linked_liability,loan2_linked_liability,loan3_linked_liability,loan4_linked_liability) values(p_user,data->>'name',(data->>'purchaseValue')::real,(data->>'currentValue')::real,(data->>'purchaseValue')::numeric,(data->>'currentValue')::numeric,data->>'currency',(data->>'valuationDate')::date,(data->>'isPrimaryResidence')::boolean,links[1],links[2],links[3],links[4]) returning id into result_id;
    elsif asset_kind='vehicle' then
     insert into stash.vehicle("user",name,purchase_value,current_value,wealth_purchase_value,wealth_current_value,currency,valuation_date,loan_linked_liability) values(p_user,data->>'name',(data->>'purchaseValue')::real,(data->>'currentValue')::real,(data->>'purchaseValue')::numeric,(data->>'currentValue')::numeric,data->>'currency',(data->>'valuationDate')::date,links[1]) returning id into result_id;
    else
     insert into stash.other_asset("user",name,purchase_value,current_value,currency,valuation_date,linked_liability) values(p_user,data->>'name',(data->>'purchaseValue')::numeric,(data->>'currentValue')::numeric,data->>'currency',(data->>'valuationDate')::date,links[1]) returning id into result_id;
    end if;
    if data->>'valuationDate' is not null then insert into stash.asset_valuation("user",asset_id,kind,value,date) values(p_user,result_id,asset_kind,(data->>'currentValue')::numeric,(data->>'valuationDate')::date); end if;
   elsif asset_kind='property' then
    update stash.property set name=data->>'name',wealth_purchase_value=(data->>'purchaseValue')::numeric,wealth_current_value=(data->>'currentValue')::numeric,currency=data->>'currency',valuation_date=(data->>'valuationDate')::date,is_primary_residence=(data->>'isPrimaryResidence')::boolean,loan1_linked_liability=links[1],loan2_linked_liability=links[2],loan3_linked_liability=links[3],loan4_linked_liability=links[4],modified_at=now() where id=record_id and "user"=p_user returning id into result_id;
   elsif asset_kind='vehicle' then
    update stash.vehicle set name=data->>'name',wealth_purchase_value=(data->>'purchaseValue')::numeric,wealth_current_value=(data->>'currentValue')::numeric,currency=data->>'currency',valuation_date=(data->>'valuationDate')::date,loan_linked_liability=links[1],modified_at=now() where id=record_id and "user"=p_user returning id into result_id;
   else
    update stash.other_asset set name=data->>'name',purchase_value=(data->>'purchaseValue')::numeric,current_value=(data->>'currentValue')::numeric,currency=data->>'currency',valuation_date=(data->>'valuationDate')::date,linked_liability=links[1] where id=record_id and "user"=p_user returning id into result_id;
   end if;
  end if;
 elsif action in ('budget.create','budget.update','budget.archive') then
  data:=p_command->'budget';
  if action='budget.create' then insert into stash.budget("user",name,direction,amount,currency,frequency,next_due) values(p_user,data->>'name',data->>'direction',(data->>'amount')::numeric,data->>'currency',data->>'frequency',(data->>'nextDue')::date) returning id into result_id;
  elsif action='budget.update' then update stash.budget set name=data->>'name',direction=data->>'direction',amount=(data->>'amount')::numeric,currency=data->>'currency',frequency=data->>'frequency',next_due=(data->>'nextDue')::date where id=record_id and "user"=p_user and deleted_at is null returning id into result_id;
  else update stash.budget set deleted_at=now() where id=record_id and "user"=p_user and deleted_at is null returning id into result_id; end if;
 elsif action='investment.trade' then
  if p_command->>'holdingId' is not null then select * into saved_holding from stash.holding where id=p_command->>'holdingId' and "user"=p_user for update;
   if not found then raise exception using errcode='P0001',message='Record is unavailable'; end if;
  else
   select * into saved_holding from stash.holding where "user"=p_user and symbol=p_command->>'symbol' and type=p_command->>'type' and currency=p_command->>'currency' for update;
   if not found then
    if p_command->>'side'<>'buy' then raise exception using errcode='P0001',message='Buy units before recording a sale'; end if;
    insert into stash.holding("user",symbol,name,type,currency,current_price,price_date) values(p_user,p_command->>'symbol',p_command->>'name',p_command->>'type',p_command->>'currency',(p_command->>'price')::numeric,(p_command->>'date')::date) returning * into saved_holding;
   end if;
  end if;
  if saved_holding.currency<>p_command->>'currency' or saved_holding.type<>p_command->>'type' or saved_holding.symbol<>p_command->>'symbol' then raise exception using errcode='P0001',message='Trade details must match the holding'; end if;
  v_units:=(p_command->>'units')::stash.wealth_precision; command_date:=(p_command->>'date')::date;
  if v_units<=0 or p_command->>'side' not in ('buy','sell') then raise exception using errcode='P0001',message='Invalid trade'; end if;
  if command_date<coalesce((select max(date) from stash.trade where "user"=p_user and holding_id=saved_holding.id),'-infinity'::date) then raise exception using errcode='P0001',message='Trade date precedes a recorded trade'; end if;
  if p_command->>'side'='sell' and v_units>saved_holding.units then raise exception using errcode='P0001',message='Sale exceeds the units held'; end if;
  insert into stash.trade("user",holding_id,side,units,price,fees,date) values(p_user,saved_holding.id,p_command->>'side',v_units,(p_command->>'price')::numeric,(p_command->>'fees')::numeric,command_date) returning id into result_id;
  update stash.holding set units=holding.units+case when p_command->>'side'='buy' then v_units else -v_units end where id=saved_holding.id and "user"=p_user;
 elsif action='investment.price' then
  command_date:=(p_command->>'date')::date;
  update stash.holding set current_price=(p_command->>'price')::numeric,price_date=command_date where id=record_id and "user"=p_user and (price_date is null or price_date<=command_date) returning id into result_id;
 elsif action='investment.dividend' then
  if not exists(select 1 from stash.holding where id=p_command->>'holdingId' and "user"=p_user) then raise exception using errcode='P0001',message='Record is unavailable'; end if;
  insert into stash.dividend("user",holding_id,amount,franking,withheld,date) values(p_user,p_command->>'holdingId',(p_command->>'amount')::numeric,(p_command->>'franking')::numeric,(p_command->>'withheld')::numeric,(p_command->>'date')::date) returning id into result_id;
 elsif action in ('super.create','super.update') then
  data:=p_command->'account';
  if action='super.create' then insert into stash.super_account("user",name,currency,balance,balance_date) values(p_user,data->>'name',data->>'currency',(data->>'balance')::numeric,(data->>'balanceDate')::date) returning id into result_id;
  else
   select * into saved_super_account from stash.super_account where id=record_id and "user"=p_user for update;
   if not found then raise exception using errcode='P0001',message='Record is unavailable'; end if;
   if exists(select 1 from stash.super_contribution where "user"=p_user and account_id=record_id) and data->>'currency'<>saved_super_account.currency then raise exception using errcode='P0001',message='Currency cannot change after contributions'; end if;
   if (data->>'balanceDate')::date<saved_super_account.balance_date then raise exception using errcode='P0001',message='Balance date precedes the current balance'; end if;
   update stash.super_account set name=data->>'name',currency=data->>'currency',balance=(data->>'balance')::numeric,balance_date=(data->>'balanceDate')::date where id=record_id and "user"=p_user returning id into result_id;
  end if;
 elsif action='super.contribution' then
  select * into saved_super_account from stash.super_account where id=p_command->>'accountId' and "user"=p_user for update;
  if not found then raise exception using errcode='P0001',message='Record is unavailable'; end if;
  command_date:=(p_command->>'date')::date;
  insert into stash.super_contribution("user",account_id,type,amount,tax,date) values(p_user,saved_super_account.id,p_command->>'type',(p_command->>'amount')::numeric,(p_command->>'tax')::numeric,command_date) returning id into result_id;
 elsif action in ('goal.create','goal.update','goal.archive') then
  data:=p_command->'goal';
  if action='goal.create' then insert into stash.wealth_goal("user",name,currency,target_amount,saved_amount,target_date) values(p_user,data->>'name',data->>'currency',(data->>'targetAmount')::numeric,(data->>'savedAmount')::numeric,(data->>'targetDate')::date) returning id into result_id;
  elsif action='goal.update' then update stash.wealth_goal set name=data->>'name',currency=data->>'currency',target_amount=(data->>'targetAmount')::numeric,saved_amount=(data->>'savedAmount')::numeric,target_date=(data->>'targetDate')::date where id=record_id and "user"=p_user and deleted_at is null returning id into result_id;
  else update stash.wealth_goal set deleted_at=now() where id=record_id and "user"=p_user and deleted_at is null returning id into result_id; end if;
 elsif action='planning.save' then
  data:=p_command->'settings';
  insert into stash.wealth_planning("user",annual_income,annual_expenses,retirement_age,current_age,expected_return,inflation,withdrawal_rate,include_super) values(p_user,(data->>'annualIncome')::numeric,(data->>'annualExpenses')::numeric,(data->>'retirementAge')::integer,(data->>'currentAge')::integer,(data->>'expectedReturn')::numeric,(data->>'inflation')::numeric,(data->>'withdrawalRate')::numeric,(data->>'includeSuper')::boolean)
  on conflict("user",currency) do update set annual_income=excluded.annual_income,annual_expenses=excluded.annual_expenses,retirement_age=excluded.retirement_age,current_age=excluded.current_age,expected_return=excluded.expected_return,inflation=excluded.inflation,withdrawal_rate=excluded.withdrawal_rate,include_super=excluded.include_super,updated_at=now(); result_id:=p_user;
 elsif action='snapshot.create' then
  -- A current snapshot must never be labelled as a historical portfolio.
  command_date:=(p_command->>'date')::date;
  if command_date<>(now() at time zone 'Australia/Perth')::date then raise exception using errcode='P0001',message='Current snapshots must use today'; end if;
  summary:=stash.wealth_summary(p_user);
  insert into stash.wealth_snapshot("user",date,assets,liabilities,super,excluded_currencies,incomplete) values(p_user,command_date,(summary->>'assets')::numeric,(summary->>'liabilities')::numeric,(summary->>'super')::numeric,array(select jsonb_array_elements_text(summary->'excludedCurrencies')),(summary->>'incomplete')::boolean)
  on conflict("user",date,currency) do update set assets=excluded.assets,liabilities=excluded.liabilities,super=excluded.super,excluded_currencies=excluded.excluded_currencies,incomplete=excluded.incomplete returning id into result_id;
 else raise exception using errcode='P0001',message='Unknown financial action';
 end if;
 if result_id is null then raise exception using errcode='P0001',message='Record is unavailable or date precedes the current record'; end if;
 result:=jsonb_build_object('success',true,'id',result_id);
 insert into stash.wealth_request("user",request_id,command,result) values(p_user,v_request_id,p_command,result);
 return result;
end $_$;

CREATE OR REPLACE FUNCTION stash.wealth_state(p_user text, p_page integer DEFAULT 1, p_limit integer DEFAULT 100) RETURNS jsonb
    LANGUAGE plpgsql STABLE
    SET search_path TO ''
    AS $_$
declare item record; rows jsonb; total bigint; result jsonb:='{}'; pagination jsonb:='{}'; planning jsonb; begin
 if not exists(select 1 from stash."user" where id=p_user) then raise exception using errcode='P0001',message='Unauthorised'; end if;
 if p_page<1 or p_page>100000 or p_limit<1 or p_limit>200 then raise exception using errcode='P0001',message='Invalid pagination'; end if;
 for item in select * from (values ('assets','asset_dto'),('liabilities','liability_dto'),('accounts','bank_account_dto'),('budgets','budget_dto'),('holdings','holding_dto'),('trades','trade_dto'),('dividends','dividend_dto'),('superAccounts','super_account_dto'),('superContributions','super_contribution_dto'),('goals','wealth_goal_dto'),('snapshots','wealth_snapshot_dto'),('liabilityPayments','liability_payment_dto'),('valuations','asset_valuation_dto')) as collections(key,relation) loop
  execute format('select count(*) from stash.%I where "user"=$1',item.relation) into total using p_user;
  execute format('select coalesce(jsonb_agg(data order by id desc),''[]''::jsonb) from (select id,data from stash.%I where "user"=$1 order by id desc limit $2 offset $3) page',item.relation) into rows using p_user,p_limit,(p_page-1)*p_limit;
  result:=result||jsonb_build_object(item.key,rows);
  pagination:=pagination||jsonb_build_object(item.key,jsonb_build_object('page',p_page,'limit',p_limit,'total',total,'hasMore',p_page::bigint*p_limit<total));
 end loop;
 select jsonb_build_object('annualIncome',annual_income,'annualExpenses',annual_expenses,'retirementAge',retirement_age,'currentAge',current_age,'expectedReturn',expected_return,'inflation',inflation,'withdrawalRate',withdrawal_rate,'includeSuper',include_super) into planning from stash.wealth_planning where "user"=p_user and currency='AUD';
 return result||jsonb_build_object('planning',coalesce(planning,'{"annualIncome":0,"annualExpenses":0,"retirementAge":60,"currentAge":30,"expectedReturn":7,"inflation":2.5,"withdrawalRate":4,"includeSuper":false}'::jsonb),'reportingCurrency','AUD','summary',stash.wealth_summary(p_user),'pagination',pagination);
end $_$;

