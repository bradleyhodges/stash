--
-- PostgreSQL database dump
--


-- Dumped from database version 18.6
-- Dumped by pg_dump version 18.6

SET LOCAL standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', true);
SET LOCAL check_function_bodies = false;
SET LOCAL xmloption = content;
SET LOCAL client_min_messages = warning;

--
-- Name: stash; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA stash;


--
-- Name: au_medicare_exemption_type; Type: TYPE; Schema: stash; Owner: -
--

CREATE TYPE stash.au_medicare_exemption_type AS ENUM (
    'none',
    'full',
    'half'
);


--
-- Name: au_tax_brackets; Type: TYPE; Schema: stash; Owner: -
--

CREATE TYPE stash.au_tax_brackets AS ENUM (
    '0',
    '15',
    '30',
    '37',
    '45'
);


--
-- Name: crypto_price_source; Type: TYPE; Schema: stash; Owner: -
--

CREATE TYPE stash.crypto_price_source AS ENUM (
    'coinmarketcap',
    'coingecko'
);


--
-- Name: employment_status; Type: TYPE; Schema: stash; Owner: -
--

CREATE TYPE stash.employment_status AS ENUM (
    'employed',
    'waiting_start',
    'resigned',
    'terminated',
    'long_leave',
    'other'
);


--
-- Name: employment_type; Type: TYPE; Schema: stash; Owner: -
--

CREATE TYPE stash.employment_type AS ENUM (
    'full',
    'casual',
    'part',
    'contractor',
    'subcontractor',
    'temp',
    'intern',
    'other',
    'self_employed'
);


--
-- Name: liability_type; Type: TYPE; Schema: stash; Owner: -
--

CREATE TYPE stash.liability_type AS ENUM (
    'car',
    'credit_card',
    'telephone',
    'loan',
    'tax',
    'bill',
    'other'
);


--
-- Name: money_frequency; Type: TYPE; Schema: stash; Owner: -
--

CREATE TYPE stash.money_frequency AS ENUM (
    'annum',
    'month',
    'fortnight',
    'week',
    'day',
    'percent'
);


--
-- Name: salary_frequency; Type: TYPE; Schema: stash; Owner: -
--

CREATE TYPE stash.salary_frequency AS ENUM (
    'm',
    'x2m',
    '2m',
    'w',
    '2w',
    '4w'
);


--
-- Name: wealth_currency; Type: DOMAIN; Schema: stash; Owner: -
--

CREATE DOMAIN stash.wealth_currency AS text
	CONSTRAINT wealth_currency_check CHECK ((VALUE ~ '^[A-Z]{3}$'::text));


--
-- Name: wealth_frequency; Type: DOMAIN; Schema: stash; Owner: -
--

CREATE DOMAIN stash.wealth_frequency AS text
	CONSTRAINT wealth_frequency_check CHECK ((VALUE = ANY (ARRAY['week'::text, 'fortnight'::text, 'month'::text, 'two-months'::text, 'quarter'::text, 'year'::text])));


--
-- Name: wealth_money; Type: DOMAIN; Schema: stash; Owner: -
--

CREATE DOMAIN stash.wealth_money AS numeric(18,2)
	CONSTRAINT wealth_money_check CHECK (((VALUE >= (0)::numeric) AND (VALUE < 'Infinity'::numeric)));


--
-- Name: wealth_precision; Type: DOMAIN; Schema: stash; Owner: -
--

CREATE DOMAIN stash.wealth_precision AS numeric(28,8)
	CONSTRAINT wealth_precision_check CHECK (((VALUE >= (0)::numeric) AND (VALUE < 'Infinity'::numeric)));


--
-- Name: application_admin_command(text, text, jsonb); Type: FUNCTION; Schema: stash; Owner: -
--

CREATE FUNCTION stash.application_admin_command(p_actor text, p_action text, p_data jsonb) RETURNS void
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
declare v_settings stash.application_settings; begin
 -- Serialize role changes with configuration changes; never remove the last administrator.
 select * into v_settings from stash.application_settings where id for update;
 if not exists(select 1 from stash.user_role where "user"=p_actor and role='admin') then
  raise exception 'Administrator access required' using errcode='42501'; end if;
 if (select count(*) from stash.application_audit where actor=p_actor and created_at>now()-interval '1 minute')>=30 then
  raise exception 'Too many settings changes' using errcode='P0001'; end if;
 if p_action='role' then
  if p_data->>'role' not in ('admin','user') or not exists(select 1 from stash."user" where id=p_data->>'userId') then
   raise exception 'User is unavailable' using errcode='P0001'; end if;
  if p_data->>'role'='user' and exists(select 1 from stash.user_role where "user"=p_data->>'userId' and role='admin')
   and (select count(*) from stash.user_role where role='admin')<=1 then
   raise exception 'Keep at least one administrator' using errcode='P0001'; end if;
  insert into stash.user_role("user",role) values(p_data->>'userId',p_data->>'role')
   on conflict("user") do update set role=excluded.role,updated_at=now();
 elsif p_action='settings' then
  if (p_data->>'version')::integer is distinct from v_settings.version then
   raise exception 'Settings changed. Reload before saving' using errcode='P0001'; end if;
  update stash.application_settings set config=p_data->'config',secrets=p_data->'secrets',version=version+1,updated_at=now() where id;
 else raise exception 'Unknown settings action' using errcode='22023'; end if;
 insert into stash.application_audit(actor,action,target) values(p_actor,p_action,case when p_action='role' then p_data->>'userId' end);
end $$;


--
-- Name: bytea_to_numeric(bytea); Type: FUNCTION; Schema: stash; Owner: -
--

CREATE FUNCTION stash.bytea_to_numeric(b bytea) RETURNS numeric
    LANGUAGE plpgsql IMMUTABLE STRICT
    SET search_path TO 'pg_catalog'
    AS $$
DECLARE
  result numeric := 0;
  i int;
  len int := octet_length(b);
BEGIN
  FOR i IN 0 .. len - 1 LOOP
    result := result * 256 + get_byte(b, i);
  END LOOP;
  RETURN result;
END;
$$;


--
-- Name: capture_liability_bank_change(); Type: FUNCTION; Schema: stash; Owner: -
--

CREATE FUNCTION stash.capture_liability_bank_change() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog'
    AS $$
declare loan stash.liability; terms jsonb; started date; ended date;
begin
    if new.deleted_at is not null then return new; end if;
    for loan in select l.* from stash.liability l
        join stash.redbark_account a on a.id=l.linked_account and a."user"=l."user" and a.deleted_at is null
        join stash.user_redbark u on u.id=a.user_redbark_id and u."user"=l."user"
        left join stash.redbark_balance b on b.account_id=a.id and b.user_redbark_id=u.id and b.deleted_at is null
        where a.id=new.account_id and u.id=new.user_redbark_id and l.deleted_at is null
          and upper(coalesce(b.currency,a.currency))=l.currency
        for update of l
    loop
        if tg_table_name='redbark_account_details' then
            terms := stash.valid_bank_loan_terms(new.payload);
            started := case when 'startDate'=any(loan.synced_fields) then coalesce((terms->>'startDate')::date,loan.start_date) else loan.start_date end;
            ended := case when 'endDate'=any(loan.synced_fields) then coalesce((terms->>'endDate')::date,loan.end_date) else loan.end_date end;
            if ended < started then started := loan.start_date; ended := loan.end_date; end if;
            update stash.liability set
                wealth_interest_rate=case when 'interestRate'=any(synced_fields) then coalesce((terms->>'interestRate')::numeric,wealth_interest_rate) else wealth_interest_rate end,
                wealth_start_balance=case when 'startBalance'=any(synced_fields) then coalesce((terms->>'startBalance')::numeric,wealth_start_balance) else wealth_start_balance end,
                wealth_minimum_payment=case when 'minimumPayment'=any(synced_fields) then coalesce((terms->>'minimumPayment')::numeric,wealth_minimum_payment) else wealth_minimum_payment end,
                wealth_frequency=case when 'minimumPayment'=any(synced_fields) then coalesce(terms->>'frequency',wealth_frequency) else wealth_frequency end,
                repayment_type=case when 'repaymentType'=any(synced_fields) then coalesce(terms->>'repaymentType',repayment_type) else repayment_type end,
                rate_type=case when 'rateType'=any(synced_fields) then coalesce(terms->>'rateType',rate_type) else rate_type end,
                start_date=started,end_date=ended
            where id=loan.id;
        end if;
        perform stash.capture_liability_bank_observations(loan.id);
    end loop;
    return new;
end $$;


--
-- Name: capture_liability_bank_observations(text); Type: FUNCTION; Schema: stash; Owner: -
--

CREATE FUNCTION stash.capture_liability_bank_observations(loan_id text) RETURNS void
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog'
    AS $$
begin
    insert into stash.liability_observation("user",liability_id,currency,date,observed_at,balance,source)
    select l."user",l.id,l.currency,(b.observed_at at time zone 'Australia/Perth')::date,b.observed_at,
        greatest(-stash.wealth_bank_major(b.current_amount,upper(coalesce(b.currency,a.currency))),0),'bank-balance'
    from stash.liability l join stash.redbark_account a on a.id=l.linked_account and a."user"=l."user" and a.deleted_at is null
    join stash.user_redbark u on u.id=a.user_redbark_id and u."user"=l."user"
    join stash.redbark_balance b on b.account_id=a.id and b.user_redbark_id=u.id and b.deleted_at is null
    where l.id=loan_id and l.deleted_at is null and l.balance_source='bank'
      and upper(coalesce(b.currency,a.currency))=l.currency
      and stash.wealth_bank_major(b.current_amount,upper(coalesce(b.currency,a.currency))) is not null
    on conflict(liability_id,source,currency,date) do update set balance=excluded.balance,observed_at=excluded.observed_at where excluded.observed_at >= liability_observation.observed_at;
    insert into stash.liability_observation("user",liability_id,currency,date,observed_at,interest_rate,source)
    select l."user",l.id,l.currency,(d.observed_at at time zone 'Australia/Perth')::date,d.observed_at,
        (stash.valid_bank_loan_terms(d.payload)->>'interestRate')::numeric,'bank-rate'
    from stash.liability l join stash.redbark_account a on a.id=l.linked_account and a."user"=l."user" and a.deleted_at is null
    join stash.user_redbark u on u.id=a.user_redbark_id and u."user"=l."user"
    join stash.redbark_account_details d on d.account_id=a.id and d.user_redbark_id=u.id and d.deleted_at is null
    left join stash.redbark_balance b on b.account_id=a.id and b.user_redbark_id=u.id and b.deleted_at is null
    where l.id=loan_id and l.deleted_at is null and 'interestRate'=any(l.synced_fields)
      and upper(coalesce(b.currency,a.currency))=l.currency
      and stash.valid_bank_loan_terms(d.payload) ? 'interestRate'
    on conflict(liability_id,source,currency,date) do update set interest_rate=excluded.interest_rate,observed_at=excluded.observed_at where excluded.observed_at >= liability_observation.observed_at;
end $$;


--
-- Name: generate_ulid(text); Type: FUNCTION; Schema: stash; Owner: -
--

CREATE FUNCTION stash.generate_ulid(prefix text DEFAULT NULL::text) RETURNS text
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
DECLARE
    ts bigint;             -- Timestamp in milliseconds
    ts_base32 text;        -- Base32-encoded timestamp
    rnd bytea;             -- 80 bits of random data (10 bytes)
    rnd_num numeric;       -- Numeric representation of the random bytes
    rnd_base32 text;       -- Base32-encoded randomness
    ulid text;             -- Concatenated ULID string (26 characters)
BEGIN
    -- Obtain current timestamp in milliseconds
    ts := floor(extract(epoch from clock_timestamp()) * 1000);
    ts_base32 := stash.to_base32(ts, 10);
    
    -- Generate 10 random bytes (80 bits) using pgcrypto
    rnd := extensions.gen_random_bytes(10);
    rnd_num := stash.bytea_to_numeric(rnd);
    rnd_base32 := stash.to_base32(rnd_num, 16);
    
    -- Concatenate the timestamp and random components
    ulid := ts_base32 || rnd_base32;
    
    -- If a prefix is provided, prepend it with an underscore delimiter
    IF prefix IS NOT NULL THEN
         RETURN prefix || '_' || ulid;
    ELSE
         RETURN ulid;
    END IF;
END;
$$;


--
-- Name: income_candidates(text, date, date, text, text, text); Type: FUNCTION; Schema: stash; Owner: -
--

CREATE FUNCTION stash.income_candidates(p_user text, p_from date, p_to date, p_provider text, p_currency text, p_mode text) RETURNS TABLE(provider text, connection_id text, account_id text, transaction_id text, provider_account text, account_name text, receipt_date date, description text, customer_id text, metadata jsonb, currency text, amount numeric, fee numeric, net numeric, kind text, observed_at timestamp with time zone)
    LANGUAGE sql STABLE
    SET search_path TO ''
    AS $$
 select 'bank',t.user_redbark_id,t.account_id,t.id,t.account_id,coalesce(a.nickname,a.name,'Bank account'),stash.income_receipt_date(t.date),coalesce(t.description,''),null::text,'{}'::jsonb,upper(coalesce(t.currency,'UNKNOWN')),stash.wealth_bank_major(t.amount,t.currency),0::numeric,stash.wealth_bank_major(t.amount,t.currency),'income',t.observed_at
 from stash.redbark_transaction t join stash.redbark_account a on a.user_redbark_id=t.user_redbark_id and a.id=t.account_id and a."user"=p_user join stash.user_redbark u on u.id=a.user_redbark_id and u."user"=p_user
 left join stash.transaction_annotation annotation on annotation."user"=p_user and annotation.user_redbark_id=t.user_redbark_id and annotation.account_id=t.account_id and annotation.transaction_id=t.id
 left join stash.redbark_category category on category.user_redbark_id=t.user_redbark_id and category.id=t.category_id and category.deleted_at is null
 left join stash.merchant merchant on merchant.id=t.merchant_id
 left join lateral(select r.is_transfer from stash.transaction_rule r where r."user"=p_user and r.enabled and stash.transaction_rule_matches(coalesce(merchant.merchant_name,t.merchant_name,'')||' '||coalesce(t.description,''),r.pattern,r.conditions) and (r.direction='any' or r.direction='income' and stash.wealth_bank_major(t.amount,t.currency)>0) order by r.created_at,r.id limit 1) matched_rule on true
 where p_provider='bank' and t.deleted_at is null and a.deleted_at is null and t.status='posted' and t.amount>0 and t.date>=(p_from-1)::text and t.date<(p_to+2)::text and stash.income_receipt_date(t.date) between p_from and p_to and (p_currency is null or upper(t.currency)=p_currency)
 and not coalesce(annotation.is_transfer,matched_rule.is_transfer,category.name ~* 'transfer',false)
 union all
 select 'stripe',t.connection_id::text,'',t.id,c.id,c.name,(t.date at time zone 'Australia/Perth')::date,t.description,t.customer_id,t.metadata,t.currency,stash.stripe_major(t.amount,t.currency),stash.stripe_major(t.fee,t.currency),stash.stripe_major(t.net,t.currency),case when t.type='stripe_fee' then 'fee' when t.amount<0 then 'refund' else 'income' end,t.observed_at
 from stash.stripe_transaction t join stash.stripe_connection c on c.id=t.connection_id and c."user"=p_user and c.livemode=(p_mode='live')
 where p_provider='stripe' and t."user"=p_user and t.status='available' and t.date>=p_from::timestamp at time zone 'Australia/Perth' and t.date<(p_to+1)::timestamp at time zone 'Australia/Perth' and (p_currency is null or t.currency=p_currency)
 and (t.type in ('charge','payment') and t.amount>0 or t.type in ('refund','payment_refund','payment_failure_refund','payment_reversal','stripe_fee') and t.amount<0);
$$;


--
-- Name: income_checked_amount(jsonb); Type: FUNCTION; Schema: stash; Owner: -
--

CREATE FUNCTION stash.income_checked_amount(p_value jsonb) RETURNS numeric
    LANGUAGE plpgsql IMMUTABLE
    SET search_path TO ''
    AS $$
declare value numeric; begin
 if p_value is null or p_value='null'::jsonb then return null; end if;
 if jsonb_typeof(p_value)<>'number' then raise exception using errcode='P0001',message='Income amount is invalid'; end if;
 value:=(p_value#>>'{}')::numeric;
 if value<0 or value>1000000000000 or value<>round(value,2) then raise exception using errcode='P0001',message='Income amount is invalid'; end if;
 return value;
end $$;


--
-- Name: income_command(text, jsonb); Type: FUNCTION; Schema: stash; Owner: -
--

CREATE FUNCTION stash.income_command(p_user text, p_command jsonb) RETURNS jsonb
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
declare action text:=p_command->>'action'; v_request uuid:=(p_command->>'requestId')::uuid; v_id text:=p_command->>'id'; saved_request stash.income_request; data jsonb; result_id text; result jsonb; employer_id text; source jsonb; target jsonb; v_account text; begin
 perform stash.income_require_owner(p_user);perform pg_advisory_xact_lock(hashtextextended('income:'||p_user,0));
 if v_request is null or jsonb_typeof(p_command)<>'object' then raise exception using errcode='P0001',message='Income request is invalid'; end if;
 select * into saved_request from stash.income_request where "user"=p_user and request_id=v_request;
 if found then
  if saved_request.command<>p_command then raise exception using errcode='P0001',message='Income request key already used with different data'; end if;
  return saved_request.result;
 end if;
 if (select count(*) from stash.income_request where "user"=p_user and created_at>now()-interval '1 minute')>=60 then raise exception using errcode='P0001',message='Too many income updates'; end if;
 if action in ('employment.create','employment.update') then
  data:=p_command->'employment';
  if action='employment.update' then
   perform 1 from stash.employment where id=v_id and "user"=p_user and deleted_at is null for update;
   if not found then raise exception using errcode='P0001',message='Employment is unavailable'; end if;
  end if;
  employer_id:=stash.income_save_employer(p_user,data->'employer');
  if action='employment.create' then
   insert into stash.employment("user",employer,type,status,start_date,resign_date,end_date,annual_salary,net_pay,pay_currency,pay_frequency,pay_day_of_week,pay_day_of_month,pay_day_of_month_2,annual_bonus_amount,annual_bonus_percent,annual_bonus_pay_frequency,au_super_percent,au_tax_no_taxfree_threshold,linked_pay_account)
   values(p_user,employer_id,(data->>'type')::stash.employment_type,(data->>'status')::stash.employment_status,(data->>'startDate')::date,(data->>'resignDate')::date,(data->>'endDate')::date,stash.income_checked_amount(data->'annualSalary'),stash.income_checked_amount(data->'netPay'),data->>'currency',(data->>'payFrequency')::stash.salary_frequency,(data->>'payDayOfWeek')::smallint,(data->>'payDayOfMonth')::smallint,(data->>'secondPayDayOfMonth')::smallint,stash.income_checked_amount(data->'annualBonusAmount'),(data->>'annualBonusPercent')::real,(data->>'bonusFrequency')::stash.money_frequency,(data->>'superPercent')::real,not (data->>'claimTaxFreeThreshold')::boolean,data->>'linkedAccountId') returning id into result_id;
  else
   update stash.employment set employer=employer_id,type=(data->>'type')::stash.employment_type,status=(data->>'status')::stash.employment_status,start_date=(data->>'startDate')::date,resign_date=(data->>'resignDate')::date,end_date=(data->>'endDate')::date,annual_salary=stash.income_checked_amount(data->'annualSalary'),net_pay=stash.income_checked_amount(data->'netPay'),pay_currency=data->>'currency',pay_frequency=(data->>'payFrequency')::stash.salary_frequency,pay_day_of_week=(data->>'payDayOfWeek')::smallint,pay_day_of_month=(data->>'payDayOfMonth')::smallint,pay_day_of_month_2=(data->>'secondPayDayOfMonth')::smallint,annual_bonus_amount=stash.income_checked_amount(data->'annualBonusAmount'),annual_bonus_percent=(data->>'annualBonusPercent')::real,annual_bonus_pay_frequency=(data->>'bonusFrequency')::stash.money_frequency,au_super_percent=(data->>'superPercent')::real,au_tax_no_taxfree_threshold=not (data->>'claimTaxFreeThreshold')::boolean,linked_pay_account=data->>'linkedAccountId',modified_at=now() where id=v_id and "user"=p_user returning id into result_id;
  end if;
 elsif action='employment.archive' then update stash.employment set deleted_at=now() where id=v_id and "user"=p_user and deleted_at is null returning id into result_id;
 elsif action in ('rental.create','rental.update') then
  data:=p_command->'rental';
  if action='rental.create' then insert into stash.rental_income("user",name,property_id,amount,currency,frequency,start_date,end_date,next_due,linked_account) values(p_user,data->>'name',data->>'propertyId',stash.income_checked_amount(data->'amount'),data->>'currency',data->>'frequency',(data->>'startDate')::date,(data->>'endDate')::date,(data->>'nextDue')::date,data->>'linkedAccountId') returning id into result_id;
  else update stash.rental_income set name=data->>'name',property_id=data->>'propertyId',amount=stash.income_checked_amount(data->'amount'),currency=data->>'currency',frequency=data->>'frequency',start_date=(data->>'startDate')::date,end_date=(data->>'endDate')::date,next_due=(data->>'nextDue')::date,linked_account=data->>'linkedAccountId' where id=v_id and "user"=p_user and deleted_at is null returning id into result_id; end if;
 elsif action='rental.archive' then update stash.rental_income set deleted_at=now() where id=v_id and "user"=p_user and deleted_at is null returning id into result_id;
 elsif action in ('rule.create','rule.update') then
  data:=p_command->'rule';
  if action='rule.create' then
   if (select count(*) from stash.income_rule where "user"=p_user and deleted_at is null)>=200 then raise exception using errcode='P0001',message='Archive an income rule before creating another'; end if;
   insert into stash.income_rule("user",name,provider,field,metadata_key,match,pattern,connection_id,account_id,target_type,target_id,enabled) values(p_user,data->>'name',data->>'provider',data->>'field',data->>'metadataKey',data->>'match',data->>'pattern',data->>'connectionId',data->>'accountId',data->'target'->>'type',data->'target'->>'id',(data->>'enabled')::boolean) returning id into result_id;
  else update stash.income_rule set name=data->>'name',provider=data->>'provider',field=data->>'field',metadata_key=data->>'metadataKey',match=data->>'match',pattern=data->>'pattern',connection_id=data->>'connectionId',account_id=data->>'accountId',target_type=data->'target'->>'type',target_id=data->'target'->>'id',enabled=(data->>'enabled')::boolean where id=v_id and "user"=p_user and deleted_at is null returning id into result_id; end if;
 elsif action='rule.archive' then update stash.income_rule set deleted_at=now() where id=v_id and "user"=p_user and deleted_at is null returning id into result_id;
 elsif action in ('receipt.assign','receipt.clear') then
  source:=p_command->'source';target:=p_command->'target';v_account:=coalesce(source->>'accountId','');
  -- Validate source ownership on clears too; removal must never turn a foreign receipt into an apparent success.
  if source->>'provider'='bank' then
   if not exists(select 1 from stash.redbark_transaction t join stash.redbark_account a on a.user_redbark_id=t.user_redbark_id and a.id=t.account_id join stash.user_redbark u on u.id=a.user_redbark_id and u."user"=a."user" where a."user"=p_user and t.user_redbark_id=source->>'connectionId' and t.account_id=v_account and t.id=source->>'transactionId' and t.deleted_at is null and a.deleted_at is null and t.status='posted' and t.amount>0) then raise exception using errcode='P0001',message='Receipt is unavailable'; end if;
  elsif source->>'provider'='stripe' then
   if not exists(select 1 from stash.stripe_transaction where "user"=p_user and connection_id::text=source->>'connectionId' and id=source->>'transactionId' and status='available') or v_account<>'' then raise exception using errcode='P0001',message='Receipt is unavailable'; end if;
  else raise exception using errcode='P0001',message='Receipt is unavailable'; end if;
  if action='receipt.assign' then
   insert into stash.income_assignment("user",provider,connection_id,account_id,transaction_id,target_type,target_id) values(p_user,source->>'provider',source->>'connectionId',v_account,source->>'transactionId',target->>'type',target->>'id') on conflict("user",provider,connection_id,account_id,transaction_id) do update set target_type=excluded.target_type,target_id=excluded.target_id,updated_at=now();
  else delete from stash.income_assignment where "user"=p_user and provider=source->>'provider' and connection_id=source->>'connectionId' and account_id=v_account and transaction_id=source->>'transactionId'; end if;
  result_id:=source->>'transactionId';
 elsif action='preference.weekStart' then
  if (p_command->>'startOfWeek')::integer not between 0 and 6 then raise exception using errcode='P0001',message='Week start is invalid'; end if;
  insert into stash.user_preferences("user",start_of_week) values(p_user,(p_command->>'startOfWeek')::smallint) on conflict("user") do update set start_of_week=excluded.start_of_week,modified_at=now(); result_id:=p_user;
 else raise exception using errcode='P0001',message='Income action is invalid';
 end if;
 if result_id is null then raise exception using errcode='P0001',message='Income record is unavailable'; end if;
 result:=jsonb_build_object('success',true,'id',result_id);
 insert into stash.income_request("user",request_id,command,result) values(p_user,v_request,p_command,result);
 return result;
end $$;


--
-- Name: income_receipt_date(text); Type: FUNCTION; Schema: stash; Owner: -
--

CREATE FUNCTION stash.income_receipt_date(p_value text) RETURNS date
    LANGUAGE plpgsql IMMUTABLE STRICT
    SET search_path TO ''
    AS $_$
declare result date; begin
 if p_value ~ '^\d{4}-\d{2}-\d{2}$' then
  result:=p_value::date;if to_char(result,'YYYY-MM-DD')<>p_value then return null; end if;return result;
 elsif p_value ~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$' then
  return (p_value::timestamptz at time zone 'Australia/Perth')::date;
 end if;
 return null;
exception when invalid_datetime_format or datetime_field_overflow then return null;
end $_$;


--
-- Name: income_receipts(text, date, date, text, text, integer, integer, text); Type: FUNCTION; Schema: stash; Owner: -
--

CREATE FUNCTION stash.income_receipts(p_user text, p_from date, p_to date, p_provider text DEFAULT 'bank'::text, p_currency text DEFAULT NULL::text, p_page integer DEFAULT 1, p_limit integer DEFAULT 100, p_mode text DEFAULT 'live'::text) RETURNS jsonb
    LANGUAGE plpgsql STABLE
    SET search_path TO ''
    AS $_$
declare row_count integer; result jsonb; begin
 perform stash.income_require_owner(p_user);
 if p_from is null or p_to is null or not isfinite(p_from) or not isfinite(p_to) or p_from>p_to or p_to-p_from>366 or p_provider is null or p_provider not in ('bank','stripe') or p_mode is null or p_mode not in ('live','test') or p_provider='bank' and p_mode<>'live' or p_currency is not null and p_currency!~'^[A-Z]{3}$' or p_page is null or p_limit is null or p_page<1 or p_page>100000 or p_limit<1 or p_limit>200 then raise exception using errcode='P0001',message='Income receipt filters are invalid'; end if;
 select count(*) into row_count from (select 1 from stash.income_candidates(p_user,p_from,p_to,p_provider,p_currency,p_mode) limit 10001) scoped;
 if row_count>10000 then raise exception using errcode='P0001',message='Narrow the date or currency filter to at most 10000 receipts'; end if;
 if p_provider='bank' and (select count(*) from stash.transaction_rule where "user"=p_user)>200 then raise exception using errcode='P0001',message='Reduce the number of transaction rules before continuing'; end if;
 if (select count(*) from stash.income_rule where "user"=p_user and deleted_at is null)>200 then raise exception using errcode='P0001',message='Archive income rules to keep at most 200 active records'; end if;
 with candidates as materialized(select * from stash.income_candidates(p_user,p_from,p_to,p_provider,p_currency,p_mode)),
 matches as(select c.*,a.target_type manual_type,a.target_id manual_id,r.rule_ids,r.target_types,r.target_ids from candidates c
  left join stash.income_assignment a on a."user"=p_user and a.provider=c.provider and a.connection_id=c.connection_id and a.account_id=c.account_id and a.transaction_id=c.transaction_id and stash.income_target_accepts(p_user,a.target_type,a.target_id,c.provider,c.account_id,c.currency)
  left join lateral(select array_agg(rule.id order by rule.id) rule_ids,array_agg(rule.target_type order by rule.id) target_types,array_agg(rule.target_id order by rule.id) target_ids from stash.income_rule rule
   where rule."user"=p_user and rule.deleted_at is null and rule.enabled and rule.provider=c.provider and (rule.connection_id is null or rule.connection_id=c.connection_id) and (rule.account_id is null or rule.account_id=c.provider_account)
   and stash.income_target_accepts(p_user,rule.target_type,rule.target_id,c.provider,c.account_id,c.currency)
   and case rule.field
    when 'description' then case rule.match when 'exact' then lower(btrim(c.description))=lower(rule.pattern) else strpos(lower(c.description),lower(rule.pattern))>0 end
    when 'customerId' then c.customer_id=rule.pattern
    when 'metadata' then case rule.match when 'exact' then c.metadata->>rule.metadata_key=rule.pattern else strpos(c.metadata->>rule.metadata_key,rule.pattern)>0 end
   end) r on true),
 resolved as(select m.*,case when manual_type is not null then manual_type when cardinality(rule_ids)=1 then target_types[1] end resolved_type,case when manual_type is not null then manual_id when cardinality(rule_ids)=1 then target_ids[1] end resolved_id,
  case when manual_type='ignore' then 'ignored' when manual_type='transfer' then 'transfer' when manual_type is not null then 'manual' when cardinality(rule_ids)>1 then 'ambiguous' when cardinality(rule_ids)=1 and target_types[1]='transfer' then 'transfer' when cardinality(rule_ids)=1 then 'automatic' else 'unassigned' end classification from matches m),
 shaped as(select r.*,jsonb_build_object('source',case when provider='bank' then jsonb_build_object('provider',provider,'connectionId',connection_id,'accountId',account_id,'transactionId',transaction_id) else jsonb_build_object('provider',provider,'connectionId',connection_id,'transactionId',transaction_id) end,'accountName',account_name,'date',receipt_date,'description',description,'customerId',customer_id,'metadata',metadata,'currency',currency,'amount',amount,'fee',fee,'net',net,'kind',kind,'observedAt',observed_at,'classification',classification,'target',case when resolved_type is not null then jsonb_strip_nulls(jsonb_build_object('type',resolved_type,'id',resolved_id)) end,'targetName',case resolved_type when 'employment' then (select m.legal_name from stash.employment e left join stash.employer m on m.id=e.employer where e.id=resolved_id and e."user"=p_user) when 'rental' then (select name from stash.rental_income where id=resolved_id and "user"=p_user) else null end,'matchingRuleIds',coalesce(to_jsonb(rule_ids),'[]'::jsonb)) data from resolved r),
 totals as(select currency,coalesce(sum(amount) filter(where kind='income'),0) received,coalesce(-sum(amount) filter(where kind='refund'),0) refunds,coalesce(sum(fee),0)+coalesce(-sum(amount) filter(where kind='fee'),0) fees,coalesce(sum(net),0) net,count(*) count,count(*) filter(where classification='unassigned') unassigned,count(*) filter(where classification='ambiguous') ambiguous,count(*) filter(where amount is null or fee is null or net is null) unavailable from shaped where classification not in ('ignored','transfer') group by currency),
 page as(select * from shaped order by receipt_date desc,provider,connection_id,account_id,transaction_id limit p_limit offset (p_page-1)*p_limit)
 select jsonb_build_object('receipts',coalesce((select jsonb_agg(data order by receipt_date desc,provider,connection_id,account_id,transaction_id) from page),'[]'::jsonb),'pagination',jsonb_build_object('page',p_page,'limit',p_limit,'total',row_count,'hasMore',p_page::bigint*p_limit<row_count),'totals',coalesce((select jsonb_agg(to_jsonb(t) order by currency) from totals t),'[]'::jsonb),'filter',jsonb_build_object('from',p_from,'to',p_to,'provider',p_provider,'currency',p_currency,'mode',p_mode)) into result;
 return result;
end $_$;


--
-- Name: income_require_owner(text); Type: FUNCTION; Schema: stash; Owner: -
--

CREATE FUNCTION stash.income_require_owner(p_user text) RETURNS void
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$ begin
 if p_user is null or not exists(select 1 from stash."user" where id=p_user) then raise exception using errcode='P0001',message='Income access is unavailable'; end if;
end $$;


--
-- Name: income_save_employer(text, jsonb); Type: FUNCTION; Schema: stash; Owner: -
--

CREATE FUNCTION stash.income_save_employer(p_user text, p_data jsonb) RETURNS text
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $_$
declare saved stash.employer; result_id text; begin
 if p_data->>'legalName' is null or length(btrim(p_data->>'legalName')) not between 1 and 160 or length(p_data->>'domain')>253 or (p_data->>'abn' is not null and p_data->>'abn'!~'^\d{11}$') then raise exception using errcode='P0001',message='Employer details are invalid'; end if;
 if p_data->>'id' is not null then
  select * into saved from stash.employer where id=p_data->>'id' and deleted_at is null and ("user"=p_user or "user" is null and exists(select 1 from stash.employment where employer=income_save_employer.p_data->>'id' and "user"=p_user)) for update;
  if not found then raise exception using errcode='P0001',message='Employer is unavailable'; end if;
  if saved."user" is null then
   if saved.legal_name is not distinct from p_data->>'legalName' and saved.au_abn is not distinct from p_data->>'abn' and saved.domain is not distinct from p_data->>'domain' then return saved.id; end if;
  else
   update stash.employer set legal_name=p_data->>'legalName',au_abn=p_data->>'abn',domain=p_data->>'domain',modified_at=now() where id=saved.id and "user"=p_user returning id into result_id;
   return result_id;
  end if;
 end if;
 insert into stash.employer("user",legal_name,au_abn,domain) values(p_user,p_data->>'legalName',p_data->>'abn',p_data->>'domain') returning id into result_id;
 return result_id;
end $_$;


--
-- Name: income_state(text, integer, integer); Type: FUNCTION; Schema: stash; Owner: -
--

CREATE FUNCTION stash.income_state(p_user text, p_page integer DEFAULT 1, p_limit integer DEFAULT 100) RETURNS jsonb
    LANGUAGE plpgsql STABLE
    SET search_path TO ''
    AS $_$
declare item record; rows jsonb; total bigint; result jsonb:='{}'; pagination jsonb:='{}'; preferences jsonb; predicate text; v_references jsonb:='{}'; reference_jobs jsonb; reference_rentals jsonb; begin
 perform stash.income_require_owner(p_user);
 if p_page is null or p_limit is null or p_page<1 or p_page>100000 or p_limit<1 or p_limit>200 then raise exception using errcode='P0001',message='Income pagination is invalid'; end if;
 for item in select * from (values('employments','income_employment_dto'),('employers','income_employer_dto'),('rentals','income_rental_dto'),('rules','income_rule_dto'),('accounts','income_account_dto'),('properties','income_property_dto'),('stripeConnections','income_stripe_dto')) collections(key,relation) loop
  predicate:=case when item.key in ('employments','rentals','accounts','properties') then ' and deleted_at is null' else '' end;
  execute format('select count(*) from stash.%I where "user"=$1%s',item.relation,predicate) into total using p_user;
  execute format('select coalesce(jsonb_agg(data order by id desc),''[]''::jsonb) from (select id,data from stash.%I where "user"=$1%s order by id desc limit $2 offset $3) page',item.relation,predicate) into rows using p_user,p_limit,(p_page-1)*p_limit;
  result:=result||jsonb_build_object(item.key,rows);pagination:=pagination||jsonb_build_object(item.key,jsonb_build_object('page',p_page,'limit',p_limit,'total',total,'hasMore',p_page::bigint*p_limit<total));
 end loop;
 -- Supplemental references are bounded by the current pages (at most 200 per config list).
 -- They retain selected names/IDs when a destination falls outside its options page.
 select coalesce(jsonb_agg(data order by id),'[]') into reference_jobs from stash.income_employment_dto where "user"=p_user and id in(select r->'target'->>'id' from jsonb_array_elements(result->'rules') r where r->'target'->>'type'='employment');
 select coalesce(jsonb_agg(data order by id),'[]') into reference_rentals from stash.income_rental_dto where "user"=p_user and id in(select r->'target'->>'id' from jsonb_array_elements(result->'rules') r where r->'target'->>'type'='rental');
 v_references:=jsonb_build_object('employments',reference_jobs,'rentals',reference_rentals);
 select coalesce(jsonb_agg(data),'[]') into rows from (select distinct e->'employer' data from jsonb_array_elements((result->'employments')||reference_jobs) e where e->'employer' is distinct from 'null'::jsonb) employers;
 v_references:=v_references||jsonb_build_object('employers',rows);
 select coalesce(jsonb_agg(data order by id),'[]') into rows from stash.income_account_dto where "user"=p_user and id in(
  select e->>'linkedAccountId' from jsonb_array_elements((result->'employments')||reference_jobs||(result->'rentals')||reference_rentals) e
  union select r->>'accountId' from jsonb_array_elements(result->'rules') r where r->>'provider'='bank');
 v_references:=v_references||jsonb_build_object('accounts',rows);
 select coalesce(jsonb_agg(data order by id),'[]') into rows from stash.income_property_dto where "user"=p_user and id in(select r->>'propertyId' from jsonb_array_elements((result->'rentals')||reference_rentals) r);
 v_references:=v_references||jsonb_build_object('properties',rows);
 select coalesce(jsonb_agg(data order by id),'[]') into rows from stash.income_stripe_dto where "user"=p_user and (id in(select r->>'connectionId' from jsonb_array_elements(result->'rules') r where r->>'provider'='stripe') or data->>'accountId' in(select r->>'accountId' from jsonb_array_elements(result->'rules') r where r->>'provider'='stripe'));
 v_references:=v_references||jsonb_build_object('stripeConnections',rows);
 select jsonb_build_object('startOfWeek',start_of_week,'stripeEnabled',is_stripe_integration_enabled,'stripeHasKey',coalesce(length(stripe_api_key)>0,false)) into preferences from stash.user_preferences where "user"=p_user;
 return result||jsonb_build_object('pagination',pagination,'references',v_references,'preferences',coalesce(preferences,'{"startOfWeek":0,"stripeEnabled":false,"stripeHasKey":false}'::jsonb));
end $_$;


--
-- Name: income_target_accepts(text, text, text, text, text, text); Type: FUNCTION; Schema: stash; Owner: -
--

CREATE FUNCTION stash.income_target_accepts(p_user text, p_type text, p_id text, p_provider text, p_account text, p_currency text) RETURNS boolean
    LANGUAGE sql STABLE
    SET search_path TO ''
    AS $$
 select case p_type
  when 'employment' then exists(select 1 from stash.employment where id=p_id and "user"=p_user and upper(pay_currency)=p_currency and (p_provider='stripe' or linked_pay_account is null or linked_pay_account=p_account))
  when 'rental' then exists(select 1 from stash.rental_income where id=p_id and "user"=p_user and currency=p_currency and (p_provider='stripe' or linked_account is null or linked_account=p_account))
  when 'transfer' then p_id is null when 'ignore' then p_id is null else false end;
$$;


--
-- Name: income_validate_links(); Type: FUNCTION; Schema: stash; Owner: -
--

CREATE FUNCTION stash.income_validate_links() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
declare v_account_id text; target_type text; target_id text; receipt_currency text; receipt_account text; begin
 -- Archiving changes lifecycle only, so unavailable old dependencies cannot trap records.
 if tg_op='UPDATE' and tg_table_name in ('employment','rental_income','income_rule') and to_jsonb(old)->>'deleted_at' is null and to_jsonb(new)->>'deleted_at' is not null and (to_jsonb(new)-'deleted_at'-'modified_at')=(to_jsonb(old)-'deleted_at'-'modified_at') then return new; end if;
 if tg_table_name='employment' then
  if new.employer is not null and not exists(select 1 from stash.employer where id=new.employer and ("user"=new."user" or "user" is null) and deleted_at is null) then raise exception using errcode='P0001',message='Employer is unavailable'; end if;
  v_account_id:=new.linked_pay_account;
 elsif tg_table_name='rental_income' then
  if not exists(select 1 from stash.property where id=new.property_id and "user"=new."user" and deleted_at is null and currency=new.currency) then raise exception using errcode='P0001',message='Property is unavailable or uses another currency'; end if;
  v_account_id:=new.linked_account;
 elsif tg_table_name in ('income_rule','income_assignment') then
  target_type:=new.target_type;target_id:=new.target_id;
  if target_type='employment' and not exists(select 1 from stash.employment where id=target_id and "user"=new."user") or target_type='rental' and not exists(select 1 from stash.rental_income where id=target_id and "user"=new."user") then raise exception using errcode='P0001',message='Income target is unavailable'; end if;
  if tg_table_name='income_rule' then
   if new.provider='stripe' then
    if new.connection_id is not null and not exists(select 1 from stash.stripe_connection where id::text=new.connection_id and "user"=new."user") or new.account_id is not null and not exists(select 1 from stash.stripe_connection c where c.id=new.account_id and "user"=new."user" and (new.connection_id is null or id::text=new.connection_id)) then raise exception using errcode='P0001',message='Provider scope is unavailable'; end if;
   else
    if new.connection_id is not null and not exists(select 1 from stash.user_redbark where id=new.connection_id and "user"=new."user") then raise exception using errcode='P0001',message='Provider scope is unavailable'; end if;
    v_account_id:=new.account_id;
    if v_account_id is not null and not exists(select 1 from stash.redbark_account a where a.id=v_account_id and "user"=new."user" and (new.connection_id is null or user_redbark_id=new.connection_id)) then raise exception using errcode='P0001',message='Provider scope is unavailable'; end if;
   end if;
  elsif new.provider='bank' then
   select upper(t.currency),t.account_id into receipt_currency,receipt_account from stash.redbark_transaction t join stash.redbark_account a on a.user_redbark_id=t.user_redbark_id and a.id=t.account_id join stash.user_redbark u on u.id=a.user_redbark_id and u."user"=a."user" where t.user_redbark_id=new.connection_id and t.account_id=new.account_id and t.id=new.transaction_id and a."user"=new."user" and a.deleted_at is null and t.deleted_at is null and t.status='posted' and t.amount>0;
   if not found then raise exception using errcode='P0001',message='Receipt is unavailable'; end if;
  else
   select currency into receipt_currency from stash.stripe_transaction where connection_id::text=new.connection_id and id=new.transaction_id and "user"=new."user" and status='available';
   if not found or new.account_id<>'' then raise exception using errcode='P0001',message='Receipt is unavailable'; end if;
  end if;
  if tg_table_name='income_assignment' and not stash.income_target_accepts(new."user",target_type,target_id,new.provider,receipt_account,receipt_currency) then raise exception using errcode='P0001',message='Income target currency or account does not match the receipt'; end if;
 end if;
 if v_account_id is not null and not exists(select 1 from stash.redbark_account a join stash.user_redbark u on u.id=a.user_redbark_id and u."user"=a."user" where a.id=v_account_id and a."user"=new."user" and a.deleted_at is null) then raise exception using errcode='P0001',message='Bank account is unavailable'; end if;
 if v_account_id is not null then
  if tg_table_name='employment' then
   if not exists(select 1 from stash.redbark_account where id=v_account_id and upper(currency)=new.pay_currency) then raise exception using errcode='P0001',message='Bank account uses another currency'; end if;
  elsif tg_table_name='rental_income' then
   if not exists(select 1 from stash.redbark_account where id=v_account_id and upper(currency)=new.currency) then raise exception using errcode='P0001',message='Bank account uses another currency'; end if;
  end if;
 end if;
 return new;
end $$;


--
-- Name: invalidate_budget_editor(); Type: FUNCTION; Schema: stash; Owner: -
--

CREATE FUNCTION stash.invalidate_budget_editor() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
declare owner_id text;
begin
    owner_id := case when TG_OP='DELETE' then OLD."user" else NEW."user" end;
    if exists(select 1 from stash."user" where id=owner_id) then
        insert into stash.budget_editor_state("user",revision) values(owner_id,gen_random_uuid()::text)
        on conflict("user") do update set revision=gen_random_uuid(),updated_at=now();
    end if;
    return null;
end;
$$;


--
-- Name: loan_term_date(text); Type: FUNCTION; Schema: stash; Owner: -
--

CREATE FUNCTION stash.loan_term_date(value text) RETURNS date
    LANGUAGE plpgsql IMMUTABLE
    SET search_path TO 'pg_catalog'
    AS $_$
begin
    if value is null or value !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then return null; end if;
    return value::date;
exception when invalid_datetime_format or datetime_field_overflow then return null;
end $_$;


--
-- Name: loan_term_decimal(text, numeric); Type: FUNCTION; Schema: stash; Owner: -
--

CREATE FUNCTION stash.loan_term_decimal(value text, maximum numeric) RETURNS numeric
    LANGUAGE plpgsql IMMUTABLE
    SET search_path TO 'pg_catalog'
    AS $_$
declare parsed numeric;
begin
    if value is null or length(value)>40 or value !~ '^[0-9]+(\.[0-9]+)?$' then return null; end if;
    parsed := value::numeric;
    if parsed > maximum then return null; end if;
    return parsed;
exception when numeric_value_out_of_range then return null;
end $_$;


--
-- Name: merchant_enrichment(text, uuid, jsonb); Type: FUNCTION; Schema: stash; Owner: -
--

CREATE FUNCTION stash.merchant_enrichment(p_action text, p_owner uuid, p_data jsonb DEFAULT '{}'::jsonb) RETURNS jsonb
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
DECLARE j stash.merchant_enrichment_job; m stash.merchant; mid text; p text; bucket date; count_used integer; cap integer;
BEGIN
 IF p_owner IS NULL THEN RAISE EXCEPTION 'owner_required'; END IF;
 IF p_action='prepare_backfill' THEN
   UPDATE stash.merchant_enrichment_job q SET state='pending',stage=CASE WHEN x.identity IS NULL THEN 'identify' ELSE 'logo' END,available_at=now(),attempts=0,research_attempt=0,last_error=NULL
   FROM stash.merchant x WHERE x.id=q.merchant_id AND q.state<>'processing' AND (x.identity IS NULL OR NOT EXISTS(SELECT 1 FROM stash.merchant_logo l WHERE l.merchant_id=x.id AND l.expires_at>now()));
   RETURN 'true'::jsonb;
 END IF;
 IF p_action='claim' THEN
   UPDATE stash.merchant_enrichment_job q SET state='pending',stage='identify',research_attempt=0,attempts=0,owner=NULL,lease_until=NULL,updated_at=now()
   FROM stash.merchant x WHERE x.id=q.merchant_id AND x.identity IS NULL AND q.state='idle' AND q.available_at<=now();
   DELETE FROM stash.merchant_logo WHERE expires_at<=now();
   -- Asset licensing has its own lifetime, independent of one-year identity freshness.
   UPDATE stash.merchant_enrichment_job q SET stage='logo',state='pending',attempts=0,available_at=now()
   FROM stash.merchant x WHERE x.id=q.merchant_id AND x.identity IS NOT NULL AND q.state='idle' AND q.available_at<=now()
   AND NOT EXISTS(SELECT 1 FROM stash.merchant_logo l WHERE l.merchant_id=x.id AND l.expires_at>now());
   SELECT q.* INTO j FROM stash.merchant_enrichment_job q JOIN stash.merchant x ON x.id=q.merchant_id
   WHERE (q.state='pending' OR (q.state='processing' AND q.lease_until<now())) AND q.available_at<=now()
   AND (NOT coalesce((p_data->>'skip_logos')::boolean,false) OR q.stage<>'logo')
   AND (NOT coalesce((p_data->>'only_logos')::boolean,false) OR q.stage='logo')
   AND (NOT coalesce((p_data->>'only_named')::boolean,false) OR x.merchant_name IS NOT NULL)
   ORDER BY CASE q.stage WHEN 'logo' THEN 0 WHEN 'fallback' THEN 1 ELSE 2 END,(x.merchant_name IS NULL),q.available_at,q.merchant_id FOR UPDATE OF q SKIP LOCKED LIMIT 1;
   IF NOT FOUND THEN RETURN 'null'::jsonb; END IF;
   UPDATE stash.merchant_enrichment_job SET state='processing',owner=p_owner,lease_until=now()+interval '4 minutes',last_attempted_at=now(),updated_at=now() WHERE merchant_id=j.merchant_id;
   SELECT * INTO m FROM stash.merchant WHERE id=j.merchant_id;
   RETURN jsonb_build_object('id',m.id,'name',m.merchant_name,'descriptor',m.descriptor,'country',m.country_code,'identity',m.identity,'stage',j.stage,'attempts',j.attempts,'researchAttempt',j.research_attempt);
 END IF;
 mid := p_data->>'id';
 -- Match ingestion's merchant -> job lock order to avoid deadlocks.
 PERFORM 1 FROM stash.merchant WHERE id=mid FOR UPDATE;
 SELECT * INTO j FROM stash.merchant_enrichment_job WHERE merchant_id=mid FOR UPDATE;
 IF NOT FOUND OR j.state<>'processing' OR j.owner IS DISTINCT FROM p_owner OR j.lease_until<=now() THEN RAISE EXCEPTION 'lease_lost'; END IF;
 IF p_action='reserve' THEN
   p := p_data->>'provider';
   IF p='openai' AND j.stage='identify' THEN bucket:=(now() AT TIME ZONE 'UTC')::date; cap:=greatest(1,least(5000,coalesce((p_data->>'daily_cap')::integer,500)));
   ELSIF p='brandfetch_transaction' AND j.stage='fallback' THEN
     IF NOT EXISTS(SELECT 1 FROM stash.merchant WHERE id=mid AND country_code IS NOT NULL AND identity IS NULL) THEN RETURN 'false'::jsonb; END IF;
     bucket:=date_trunc('month',now() AT TIME ZONE 'UTC')::date; cap:=100;
     INSERT INTO stash.merchant_provider_usage(provider,period,used) VALUES('brandfetch_transaction_day',(now() AT TIME ZONE 'UTC')::date,0) ON CONFLICT DO NOTHING;
     SELECT used INTO count_used FROM stash.merchant_provider_usage WHERE provider='brandfetch_transaction_day' AND period=(now() AT TIME ZONE 'UTC')::date FOR UPDATE;
     -- Daily usage is telemetry; the enforceable allowance is 100 per month.
   ELSE RAISE EXCEPTION 'invalid_reservation'; END IF;
   INSERT INTO stash.merchant_provider_usage(provider,period,used) VALUES(p,bucket,1)
   ON CONFLICT(provider,period) DO UPDATE SET used=stash.merchant_provider_usage.used+1 WHERE stash.merchant_provider_usage.used<cap
   RETURNING used INTO count_used;
   IF count_used IS NOT NULL AND p='brandfetch_transaction' THEN
     UPDATE stash.merchant_provider_usage SET used=used+1 WHERE provider='brandfetch_transaction_day' AND period=(now() AT TIME ZONE 'UTC')::date;
   END IF;
   RETURN to_jsonb(count_used IS NOT NULL);
 ELSIF p_action='identified' THEN
   IF j.stage NOT IN ('identify','fallback') OR jsonb_typeof(p_data->'identity') IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'invalid_identity'; END IF;
   DELETE FROM stash.merchant_logo l USING stash.merchant x WHERE l.merchant_id=mid AND x.id=mid AND x.identity->>'domain' IS DISTINCT FROM p_data->'identity'->>'domain';
   UPDATE stash.merchant SET identity=p_data->'identity',identified_at=now(),refresh_after=now()+interval '1 year' WHERE id=mid;
   UPDATE stash.merchant_enrichment_job SET stage='logo',state='pending',attempts=0,owner=NULL,lease_until=NULL,available_at=now(),last_error=NULL,updated_at=now() WHERE merchant_id=mid;
 ELSIF p_action='research' THEN
   IF j.stage<>'identify' OR j.research_attempt<>0 THEN RAISE EXCEPTION 'invalid_research_pass'; END IF;
   UPDATE stash.merchant_enrichment_job SET research_attempt=1,state='pending',owner=NULL,lease_until=NULL,available_at=now(),updated_at=now() WHERE merchant_id=mid;
 ELSIF p_action='fallback' THEN
   IF j.stage<>'identify' THEN RAISE EXCEPTION 'invalid_stage'; END IF;
   UPDATE stash.merchant_enrichment_job SET stage='fallback',state='pending',attempts=0,owner=NULL,lease_until=NULL,available_at=now(),updated_at=now() WHERE merchant_id=mid;
 ELSIF p_action='logo' THEN
   IF j.stage<>'logo' THEN RAISE EXCEPTION 'invalid_stage'; END IF;
   INSERT INTO stash.merchant_logo(merchant_id,content,content_type,sha256,domain,expires_at)
   VALUES(mid,decode(p_data->>'base64','base64'),p_data->>'content_type',p_data->>'sha256',p_data->>'domain',now()+interval '30 days')
   ON CONFLICT(merchant_id) DO UPDATE SET content=EXCLUDED.content,content_type=EXCLUDED.content_type,sha256=EXCLUDED.sha256,domain=EXCLUDED.domain,fetched_at=now(),expires_at=EXCLUDED.expires_at;
   UPDATE stash.merchant_enrichment_job SET state='idle',last_completed_at=now(),available_at=now()+interval '29 days',owner=NULL,lease_until=NULL,last_error=NULL,updated_at=now() WHERE merchant_id=mid;
 ELSIF p_action IN ('negative','complete','retry','defer') THEN
   IF p_action='complete' AND j.stage='logo' AND p_data->>'logo_url' LIKE 'https://cdn.brandfetch.io/domain/%' THEN
     UPDATE stash.merchant SET identity=jsonb_set(identity,'{logo_url}',p_data->'logo_url') WHERE id=mid AND identity IS NOT NULL;
   END IF;
   UPDATE stash.merchant_enrichment_job SET
    state=CASE WHEN p_action IN ('negative','complete') OR (p_action='retry' AND attempts>=4) THEN 'idle' ELSE 'pending' END,
    available_at=now()+CASE WHEN p_action IN ('negative','complete') OR (p_action='retry' AND attempts>=4) THEN stash.merchant_next_retry_at(now())-now()
      WHEN p_action='defer' AND p_data->>'code'='fallback_run_limit' THEN interval '5 minutes' WHEN p_action='defer' THEN interval '1 day' ELSE least(3600,60*power(2,attempts)) * interval '1 second' END,
    attempts=attempts+CASE WHEN p_action='retry' THEN 1 ELSE 0 END,
    last_completed_at=CASE WHEN p_action IN ('negative','complete') OR (p_action='retry' AND attempts>=4) THEN now() ELSE last_completed_at END,
    last_error=left(p_data->>'code',80),owner=NULL,lease_until=NULL,updated_at=now() WHERE merchant_id=mid;
 ELSE RAISE EXCEPTION 'unknown_action'; END IF;
 RETURN 'true'::jsonb;
END $$;


--
-- Name: merchant_invalidate_rule(); Type: FUNCTION; Schema: stash; Owner: -
--

CREATE FUNCTION stash.merchant_invalidate_rule() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
BEGIN
    -- The existing merchant_link trigger relinks every projected payload. Its rule
    -- provenance must be cleared too, even when a provider replays identical data.
    NEW.merchant_rule_id := NULL;
    NEW.merchant_rule_version := NULL;
    RETURN NEW;
END
$$;


--
-- Name: merchant_link_transaction(); Type: FUNCTION; Schema: stash; Owner: -
--

CREATE FUNCTION stash.merchant_link_transaction() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $_$
DECLARE n text; d text; c text; k text; mid text;
BEGIN
 IF NEW.deleted_at IS NOT NULL THEN RETURN NEW; END IF;
 n := nullif(stash.merchant_safe_label(NEW.payload->>'merchant_name'),'');
 IF lower(n) IN ('null','unknown','n/a') THEN n := NULL; END IF;
 d := stash.merchant_safe_label(NEW.payload->>'description');
 IF n IS NULL AND d = '' THEN NEW.merchant_id := NULL; RETURN NEW; END IF;
 -- Only explicit country metadata; never infer transaction country from account/currency.
 c := upper(NEW.payload->>'country_code');
 IF c IS NULL OR c !~ '^[A-Z]{2}$' THEN
   c := CASE substring(d FROM ' ([A-Z]{3})$') WHEN 'AUS' THEN 'AU' WHEN 'USA' THEN 'US' WHEN 'GBR' THEN 'GB' WHEN 'NZL' THEN 'NZ' ELSE NULL END;
 END IF;
 k := (CASE WHEN n IS NULL THEN 'descriptor:' ELSE 'name:' END) || lower(coalesce(n,d)) || ':' || coalesce(c,'');
 INSERT INTO stash.merchant(lookup_key,merchant_name,descriptor,country_code) VALUES(k,n,d,c)
 ON CONFLICT(lookup_key) DO UPDATE SET last_seen_at=now() RETURNING id INTO mid;
 NEW.merchant_id := mid;
 INSERT INTO stash.merchant_enrichment_job(merchant_id) VALUES(mid) ON CONFLICT(merchant_id) DO NOTHING;
 UPDATE stash.merchant_enrichment_job j SET state='pending',stage='identify',attempts=0,research_attempt=0,available_at=now(),last_error=NULL,updated_at=now()
 FROM stash.merchant m WHERE j.merchant_id=mid AND m.id=mid AND j.state='idle' AND j.available_at<=now()
 AND (m.identity IS NULL OR m.refresh_after<=now());
 RETURN NEW;
END $_$;


--
-- Name: merchant_next_retry_at(timestamp with time zone); Type: FUNCTION; Schema: stash; Owner: -
--

CREATE FUNCTION stash.merchant_next_retry_at(base_time timestamp with time zone) RETURNS timestamp with time zone
    LANGUAGE sql
    SET search_path TO ''
    AS $$
 SELECT ((date_trunc('month',base_time AT TIME ZONE 'UTC')+interval '1 month') + random()*((date_trunc('month',base_time AT TIME ZONE 'UTC')+interval '2 months')-(date_trunc('month',base_time AT TIME ZONE 'UTC')+interval '1 month'))) AT TIME ZONE 'UTC'
$$;


--
-- Name: merchant_safe_label(text); Type: FUNCTION; Schema: stash; Owner: -
--

CREATE FUNCTION stash.merchant_safe_label(value text) RETURNS text
    LANGUAGE sql IMMUTABLE
    SET search_path TO ''
    AS $$
 SELECT left(trim(regexp_replace(regexp_replace(regexp_replace(normalize(coalesce(value,''), NFKC),
 '[[:alnum:]._%+-]+@[[:alnum:].-]+\.[[:alpha:]]{2,}', '[email]', 'gi'),
 '[0-9][0-9 -]{6,}[0-9]', '[number]', 'g'), '[[:space:]]+', ' ', 'g')),256)
$$;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: notification_delivery; Type: TABLE; Schema: stash; Owner: -
--

CREATE TABLE stash.notification_delivery (
    id text DEFAULT stash.generate_ulid(NULL::text) NOT NULL,
    "user" text NOT NULL,
    channel text NOT NULL,
    event text NOT NULL,
    dedupe_key text NOT NULL,
    device_id text,
    payload jsonb NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL,
    attempts integer DEFAULT 0 NOT NULL,
    available_at timestamp with time zone DEFAULT now() NOT NULL,
    lease_token uuid,
    lease_until timestamp with time zone,
    error_code text,
    provider_id text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    completed_at timestamp with time zone,
    CONSTRAINT notification_delivery_channel_check CHECK ((channel = ANY (ARRAY['email'::text, 'push'::text, 'discord'::text, 'sms'::text]))),
    CONSTRAINT notification_delivery_event_check CHECK ((event = ANY (ARRAY['monthly_digest'::text, 'bill_due'::text, 'large_purchase'::text, 'rent_overdue'::text, 'test'::text]))),
    CONSTRAINT notification_delivery_id_ulid CHECK ((id ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'::text)),
    CONSTRAINT notification_delivery_payload_check CHECK ((jsonb_typeof(payload) = 'object'::text)),
    CONSTRAINT notification_delivery_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'sending'::text, 'accepted'::text, 'failed'::text, 'uncertain'::text, 'cancelled'::text])))
);


--
-- Name: notification_claim(); Type: FUNCTION; Schema: stash; Owner: -
--

CREATE FUNCTION stash.notification_claim() RETURNS SETOF stash.notification_delivery
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
declare v_row stash.notification_delivery; begin
 -- Expired claims are uncertain, never blindly resent: SMS/Discord lack idempotency.
 update stash.notification_delivery set status='uncertain',error_code='worker_interrupted',completed_at=now()
 where status='sending' and lease_until<now();
 select * into v_row from stash.notification_delivery where status='pending' and available_at<=now()
 order by available_at,id limit 1 for update skip locked;
 if not found then return; end if;
 return query update stash.notification_delivery set status='sending',attempts=attempts+1,lease_token=gen_random_uuid(),lease_until=now()+interval '2 minutes'
 where id=v_row.id returning *;
end $$;


--
-- Name: notification_digest(text, date); Type: FUNCTION; Schema: stash; Owner: -
--

CREATE FUNCTION stash.notification_digest(p_user text, p_month date) RETURNS jsonb
    LANGUAGE plpgsql STABLE
    SET search_path TO ''
    AS $$
declare v_end date; v_prior date; result jsonb; begin
 if p_month is null or not isfinite(p_month) or p_month<>date_trunc('month',p_month)::date or p_month<'2000-01-01' or p_month>current_date then
  raise exception 'Invalid digest month' using errcode='22023'; end if;
 v_end:=(p_month+interval '1 month')::date-1; v_prior:=(p_month-interval '1 month')::date;
 if (select count(*) from (select 1 from stash.notification_spending(p_user,v_prior,v_end) limit 50001) bounded)>50000 then
  raise exception 'Digest transaction limit exceeded' using errcode='P0001'; end if;
 with spending as materialized(select * from stash.notification_spending(p_user,v_prior,v_end)),
 current_spend as (select * from spending where day>=p_month and currency='AUD' and amount is not null),
 opening as (select * from stash.wealth_snapshot where "user"=p_user and currency='AUD' and date=p_month-1 order by created_at desc limit 1),
 closing as (select * from stash.wealth_snapshot where "user"=p_user and currency='AUD' and date between p_month and v_end order by date desc,created_at desc limit 1)
 select jsonb_build_object(
  'month',p_month,'end',v_end,'currency','AUD',
  'spend',coalesce((select sum(amount) from current_spend),0),
  'previousSpend',coalesce((select sum(amount) from spending where day<p_month and currency='AUD' and amount is not null),0),
  'count',(select count(*) from current_spend),
  'excludedCurrencies',coalesce((select jsonb_agg(distinct currency) from spending where day>=p_month and currency<>'AUD'),'[]'::jsonb),
  'unknownAmounts',(select count(*) from spending where day>=p_month and amount is null),
  'accountCount',(select count(*) from stash.redbark_account a join stash.user_redbark u on u.id=a.user_redbark_id and u."user"=p_user where a."user"=p_user and a.deleted_at is null),
  'observedAt',(select max(observed_at) from spending where day>=p_month),
  'opening',(select jsonb_build_object('date',date,'value',assets+super-liabilities,'incomplete',incomplete,'excludedCurrencies',excluded_currencies) from opening),
  'closing',(select jsonb_build_object('date',date,'value',assets+super-liabilities,'incomplete',incomplete,'excludedCurrencies',excluded_currencies) from closing),
  'categories',coalesce((select jsonb_agg(jsonb_build_object('name',category,'amount',amount) order by amount desc,category) from (select category,sum(amount) amount from current_spend group by category order by amount desc,category limit 3) x),'[]'::jsonb),
  'merchants',coalesce((select jsonb_agg(jsonb_build_object('name',merchant,'amount',amount) order by amount desc,merchant) from (select merchant,sum(amount) amount from current_spend group by merchant order by amount desc,merchant limit 3) x),'[]'::jsonb),
  'purchases',coalesce((select jsonb_agg(jsonb_build_object('name',merchant,'amount',amount,'date',day) order by amount desc,day,merchant) from (select * from current_spend order by amount desc,day,merchant limit 3) x),'[]'::jsonb)
 ) into result;
 return result;
end $$;


--
-- Name: notification_enqueue(text, text, text, text, jsonb, text); Type: FUNCTION; Schema: stash; Owner: -
--

CREATE FUNCTION stash.notification_enqueue(p_user text, p_channel text, p_event text, p_key text, p_payload jsonb, p_device text DEFAULT NULL::text) RETURNS boolean
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
declare v_count integer; begin
 perform 1 from stash."user" where id=p_user for update;
 if not found then raise exception 'User is unavailable' using errcode='42501'; end if;
 if p_device is not null and not exists(select 1 from stash.push_subscription where id=p_device and "user"=p_user) then raise exception 'Device is unavailable' using errcode='42501'; end if;
 if p_event='test' and exists(select 1 from stash.notification_delivery where "user"=p_user and event='test' and created_at>now()-interval '10 minutes') then
  raise exception 'Wait ten minutes before sending another test' using errcode='P0001'; end if;
 -- Protect paid providers and avoid alert storms. Digests have their own monthly key.
 if p_event<>'monthly_digest' and (select count(*) from stash.notification_delivery where "user"=p_user and channel=p_channel and created_at>now()-interval '1 day')>=20 then return false; end if;
 insert into stash.notification_delivery("user",channel,event,dedupe_key,payload,device_id)
 values(p_user,p_channel,p_event,p_key,p_payload,p_device) on conflict("user",channel,dedupe_key) do nothing;
 get diagnostics v_count=row_count; return v_count=1;
end $$;


--
-- Name: notification_finish(text, uuid, text, text, text, integer); Type: FUNCTION; Schema: stash; Owner: -
--

CREATE FUNCTION stash.notification_finish(p_id text, p_lease uuid, p_status text, p_code text DEFAULT NULL::text, p_provider text DEFAULT NULL::text, p_retry_seconds integer DEFAULT 60) RETURNS void
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$ begin
 if p_status not in ('pending','accepted','failed','uncertain','cancelled') or p_retry_seconds not between 1 and 86400 then raise exception 'Invalid delivery result' using errcode='22023'; end if;
 update stash.notification_delivery set status=case when p_status='pending' and attempts>=4 then 'failed' else p_status end,
 error_code=left(p_code,80),provider_id=left(p_provider,200),available_at=now()+make_interval(secs=>p_retry_seconds),
 lease_token=null,lease_until=null,completed_at=case when p_status='pending' and attempts<4 then null else now() end
 where id=p_id and lease_token=p_lease and status='sending';
 if not found then raise exception 'Delivery lease expired' using errcode='P0001'; end if;
end $$;


--
-- Name: notification_large_purchases(text, date, numeric); Type: FUNCTION; Schema: stash; Owner: -
--

CREATE FUNCTION stash.notification_large_purchases(p_user text, p_day date, p_threshold numeric) RETURNS jsonb
    LANGUAGE sql STABLE
    SET search_path TO ''
    AS $$
 select jsonb_build_object('count',count(*),'amount',coalesce(sum(amount),0)) from stash.notification_spending(p_user,p_day,p_day) where currency='AUD' and amount>=p_threshold;
$$;


--
-- Name: notification_prune(); Type: FUNCTION; Schema: stash; Owner: -
--

CREATE FUNCTION stash.notification_prune() RETURNS void
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$ begin
 -- Bound housekeeping so a backlog cannot consume a whole delivery run.
 delete from stash.notification_delivery where id in (select id from stash.notification_delivery where created_at<now()-interval '90 days' and status not in ('pending','sending') order by created_at limit 500);
 delete from stash.application_audit where id in (select id from stash.application_audit where created_at<now()-interval '1 year' order by created_at limit 500);
end $$;


--
-- Name: notification_preference; Type: TABLE; Schema: stash; Owner: -
--

CREATE TABLE stash.notification_preference (
    "user" text NOT NULL,
    version integer DEFAULT 0 NOT NULL,
    config jsonb DEFAULT '{}'::jsonb NOT NULL,
    discord_webhook text,
    next_scan_at timestamp with time zone DEFAULT now() NOT NULL,
    enabled_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT notification_preference_config_check CHECK ((jsonb_typeof(config) = 'object'::text))
);


--
-- Name: notification_schedule_claim(); Type: FUNCTION; Schema: stash; Owner: -
--

CREATE FUNCTION stash.notification_schedule_claim() RETURNS SETOF stash.notification_preference
    LANGUAGE sql
    SET search_path TO ''
    AS $$
 update stash.notification_preference set next_scan_at=now()+interval '1 hour'
 where "user" in (select "user" from stash.notification_preference where next_scan_at<=now() order by next_scan_at,"user" limit 1 for update skip locked)
 returning *;
$$;


--
-- Name: notification_spending(text, date, date); Type: FUNCTION; Schema: stash; Owner: -
--

CREATE FUNCTION stash.notification_spending(p_user text, p_from date, p_to date) RETURNS TABLE(day date, amount numeric, currency text, merchant text, category text, observed_at timestamp with time zone)
    LANGUAGE sql STABLE
    SET search_path TO ''
    AS $$
 select stash.income_receipt_date(t.date),-stash.wealth_bank_major(t.amount,t.currency),upper(coalesce(t.currency,'UNKNOWN')),
 left(coalesce(nullif(m.merchant_name,''),nullif(t.merchant_name,''),nullif(t.description,''),'Unknown merchant'),160),
 left(coalesce(n.category,r.category,c.name,'Uncategorised'),100),t.observed_at
 from stash.redbark_transaction t
 join stash.redbark_account a on a.user_redbark_id=t.user_redbark_id and a.id=t.account_id and a."user"=p_user and a.deleted_at is null
 join stash.user_redbark u on u.id=a.user_redbark_id and u."user"=p_user
 left join stash.transaction_annotation n on n."user"=p_user and n.user_redbark_id=t.user_redbark_id and n.account_id=t.account_id and n.transaction_id=t.id
 left join stash.redbark_category c on c.user_redbark_id=t.user_redbark_id and c.id=t.category_id and c.deleted_at is null
 left join stash.merchant m on m.id=t.merchant_id
 left join lateral(select r.category,r.is_transfer from stash.transaction_rule r where r."user"=p_user and r.enabled
  and r.direction in ('any','expense') and stash.transaction_rule_matches(coalesce(m.merchant_name,t.merchant_name,'')||' '||coalesce(t.description,''),r.pattern,r.conditions)
  order by r.created_at,r.id limit 1) r on true
 where t.deleted_at is null and t.status='posted' and t.amount<0
 and t.date>=(p_from-1)::text and t.date<(p_to+2)::text
 and stash.income_receipt_date(t.date) between p_from and p_to
 and not coalesce(n.is_transfer,r.is_transfer,c.name ~* 'transfer',false);
$$;


--
-- Name: notification_user_command(text, text, jsonb); Type: FUNCTION; Schema: stash; Owner: -
--

CREATE FUNCTION stash.notification_user_command(p_user text, p_action text, p_data jsonb) RETURNS void
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
declare v_version integer; begin
 perform 1 from stash."user" where id=p_user for update;
 if not found then raise exception 'User is unavailable' using errcode='42501'; end if;
 if p_action='preferences' then
  select version into v_version from stash.notification_preference where "user"=p_user for update;
  if coalesce(v_version,0) is distinct from (p_data->>'version')::integer then
   raise exception 'Settings changed. Reload before saving' using errcode='P0001'; end if;
  insert into stash.notification_preference("user",version,config,discord_webhook)
   values(p_user,1,p_data->'config',p_data->>'webhook')
   on conflict("user") do update set version=notification_preference.version+1,config=excluded.config,
    discord_webhook=excluded.discord_webhook,updated_at=now();
 elsif p_action='subscribe' then
  if exists(select 1 from stash.push_subscription where endpoint_hash=p_data->>'hash' and "user"<>p_user) then
   raise exception 'This browser is registered to another account. Remove its subscription first' using errcode='P0001'; end if;
  if (select count(*) from stash.push_subscription where "user"=p_user)>=10 and not exists(select 1 from stash.push_subscription where endpoint_hash=p_data->>'hash' and "user"=p_user) then
   raise exception 'Remove a device before adding another' using errcode='P0001'; end if;
  insert into stash.push_subscription("user",endpoint_hash,subscription,label) values(p_user,p_data->>'hash',p_data->>'subscription',p_data->>'label')
   on conflict(endpoint_hash) do update set subscription=excluded.subscription,label=excluded.label;
 elsif p_action='unsubscribe' then
  delete from stash.push_subscription where id=p_data->>'id' and "user"=p_user;
 else raise exception 'Unknown notification action' using errcode='22023'; end if;
end $$;


--
-- Name: redbark_consumer(text, uuid, jsonb); Type: FUNCTION; Schema: stash; Owner: -
--

CREATE FUNCTION stash.redbark_consumer(p_action text, p_owner uuid, p_data jsonb DEFAULT '{}'::jsonb) RETURNS jsonb
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
DECLARE
    v_cycle stash.redbark_consumer_cycle;
    v_task stash.redbark_consumer_task;
    v_account text;
    v_profile jsonb;
    v_item jsonb;
    v_count integer;
    v_status text;
BEGIN
    IF p_action = 'acquire' THEN
        INSERT INTO stash.redbark_consumer_lease(id, owner, expires_at)
        VALUES (true, p_owner, clock_timestamp() + interval '330 seconds')
        ON CONFLICT (id) DO UPDATE SET owner = EXCLUDED.owner, expires_at = EXCLUDED.expires_at
        WHERE redbark_consumer_lease.expires_at < clock_timestamp();
        GET DIAGNOSTICS v_count = ROW_COUNT;
        RETURN jsonb_build_object('acquired', v_count = 1);
    END IF;
    PERFORM 1 FROM stash.redbark_consumer_lease
        WHERE id AND owner = p_owner AND expires_at > clock_timestamp() FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Consumer lease lost' USING ERRCODE = '55000'; END IF;
    IF p_action = 'release' THEN
        DELETE FROM stash.redbark_consumer_lease WHERE id AND owner = p_owner;
        RETURN '{}';
    END IF;

    IF p_action = 'enqueue' THEN
        v_profile := p_data->'profile';
        v_account := v_profile->>'id';
        IF v_account IS NULL OR v_profile->>'object' <> 'account' THEN
            RAISE EXCEPTION 'Invalid Redbark account';
        END IF;
        -- Verify a local association, never attach an arbitrary API account to a user.
        IF NOT EXISTS (SELECT 1 FROM stash.user_redbark WHERE remote_id = v_account) THEN
            RAISE EXCEPTION 'Redbark account has no local association' USING ERRCODE = '22023';
        END IF;
        SELECT * INTO v_cycle FROM stash.redbark_consumer_cycle
            WHERE source_account_id = v_account AND status = 'running';
        IF FOUND THEN RETURN jsonb_build_object('cycle_id', v_cycle.id, 'resumed', true); END IF;
        INSERT INTO stash.redbark_consumer_cycle(source_account_id, scheduled_hour)
            VALUES (v_account, date_trunc('hour', now())) ON CONFLICT DO NOTHING RETURNING * INTO v_cycle;
        IF NOT FOUND THEN RETURN jsonb_build_object('already_scheduled', true); END IF;
        UPDATE stash.user_redbark SET plan = v_profile->>'plan', status = v_profile->>'status',
            entitlements = v_profile->'entitlements', limits = v_profile->'limits', billing = v_profile->'billing',
            timezone = v_profile->>'timezone', api_version = v_profile->>'api_version', modified_at = now(),
            payload=v_profile, observed_at=now()
            WHERE remote_id = v_account;
        INSERT INTO stash.redbark_resource(source_account_id,kind,resource_id,payload,seen_cycle)
            VALUES(v_account,'account',v_account,v_profile,v_cycle.id)
            ON CONFLICT(source_account_id,kind,scope_id,resource_id) DO UPDATE
            SET payload=EXCLUDED.payload, seen_cycle=EXCLUDED.seen_cycle, observed_at=now(), deleted_at=NULL,
                changed_at=CASE WHEN redbark_resource.payload IS DISTINCT FROM EXCLUDED.payload THEN now() ELSE redbark_resource.changed_at END;
        FOR v_item IN SELECT value FROM jsonb_array_elements(p_data->'jobs') LOOP
            INSERT INTO stash.redbark_consumer_task(cycle_id,job_key,kind,scope_id,spec,reconcile,priority)
            VALUES(v_cycle.id,v_item->>'key',v_item->>'kind',v_item->>'scope',v_item,
                (v_item->>'reconcile')::boolean,(v_item->>'priority')::integer) ON CONFLICT DO NOTHING;
        END LOOP;
        -- Non-enumerable hosted flows are rediscovered through events and refreshed by known ID.
        INSERT INTO stash.redbark_consumer_task(cycle_id,job_key,kind,scope_id,spec,reconcile,priority)
        SELECT v_cycle.id,'known:'||kind||':'||resource_id,kind,'',
            jsonb_build_object('key','known:'||kind||':'||resource_id,'operation','get_'||kind,
                'input',jsonb_build_object('path',jsonb_build_object('id',resource_id)),
                'kind',kind,'scope','','reconcile',false,'priority',45),false,45
        FROM stash.redbark_resource WHERE source_account_id=v_account
            AND kind IN ('link_session','destination_link') AND deleted_at IS NULL
        ON CONFLICT DO NOTHING;
        -- History is operational, bounded to 30 days. Active work is never removed.
        DELETE FROM stash.redbark_consumer_cycle WHERE status <> 'running' AND finished_at < now() - interval '30 days';
        RETURN jsonb_build_object('cycle_id',v_cycle.id,'resumed',false);
    END IF;

    v_account := p_data->>'account';
    SELECT * INTO v_cycle FROM stash.redbark_consumer_cycle
        WHERE source_account_id = v_account AND status = 'running' FOR UPDATE;
    IF NOT FOUND THEN RETURN jsonb_build_object('idle',true); END IF;
    IF p_action = 'next' THEN
        SELECT * INTO v_task FROM stash.redbark_consumer_task
            WHERE cycle_id=v_cycle.id AND status='pending' AND available_at<=now()
            ORDER BY priority, updated_at, id LIMIT 1;
        IF FOUND THEN RETURN jsonb_build_object('task',to_jsonb(v_task),'started_at',v_cycle.started_at); END IF;
        RETURN jsonb_build_object('waiting', EXISTS(SELECT 1 FROM stash.redbark_consumer_task WHERE cycle_id=v_cycle.id AND status='pending'));
    END IF;

    IF p_action IN ('commit','fail') THEN
        SELECT * INTO v_task FROM stash.redbark_consumer_task
            WHERE id=(p_data->>'task_id')::uuid AND cycle_id=v_cycle.id AND status='pending' FOR UPDATE;
        IF NOT FOUND OR v_task.revision IS DISTINCT FROM (p_data->>'revision')::integer THEN
            RAISE EXCEPTION 'Stale task revision' USING ERRCODE='55000';
        END IF;
        IF p_action='fail' THEN
            IF p_data->>'code' IN ('resource_missing','resource_not_found')
                AND v_task.spec->>'operation' IN ('get_link_session','get_destination_link') THEN
                UPDATE stash.redbark_resource SET deleted_at=now()
                WHERE source_account_id=v_account AND kind=v_task.kind
                    AND resource_id=v_task.spec#>>'{input,path,id}' AND deleted_at IS NULL;
            END IF;
            v_status := CASE WHEN (p_data->>'skip')::boolean THEN 'skipped'
                WHEN (p_data->>'retry')::boolean AND v_task.attempts<4 THEN 'pending' ELSE 'failed' END;
            UPDATE stash.redbark_consumer_task SET status=v_status, attempts=attempts+1,
                revision=revision+1, updated_at=now(),
                available_at=now()+make_interval(secs=>LEAST(86400,GREATEST(1,(p_data->>'delay_seconds')::integer))),
                error_code=left(p_data->>'code',100),request_id=left(p_data->>'request_id',100)
                WHERE id=v_task.id;
            RETURN jsonb_build_object('status',v_status);
        END IF;
        IF jsonb_array_length(p_data->'records')>1000 OR jsonb_array_length(p_data->'children')>1000 THEN
            RAISE EXCEPTION 'Page exceeds consumer batch limit';
        END IF;
        FOR v_item IN SELECT value FROM jsonb_array_elements(p_data->'records') LOOP
            INSERT INTO stash.redbark_resource(source_account_id,kind,scope_id,resource_id,payload,seen_cycle)
            VALUES(v_account,v_task.kind,v_task.scope_id,
                CASE WHEN v_task.kind='institution' THEN '['||to_json(v_item#>>'{payload,provider}')::text||','||to_json(v_item#>>'{payload,id}')::text||']' ELSE v_item->>'id' END,
                v_item->'payload',v_cycle.id)
            ON CONFLICT(source_account_id,kind,scope_id,resource_id) DO UPDATE SET payload=EXCLUDED.payload,
                seen_cycle=EXCLUDED.seen_cycle,observed_at=now(),deleted_at=NULL,
                changed_at=CASE WHEN redbark_resource.payload IS DISTINCT FROM EXCLUDED.payload THEN now() ELSE redbark_resource.changed_at END;
        END LOOP;
        FOR v_item IN SELECT value FROM jsonb_array_elements(p_data->'children') LOOP
            INSERT INTO stash.redbark_consumer_task(cycle_id,job_key,kind,scope_id,spec,reconcile,priority)
            VALUES(v_cycle.id,v_item->>'key',v_item->>'kind',v_item->>'scope',v_item,
                (v_item->>'reconcile')::boolean,(v_item->>'priority')::integer) ON CONFLICT DO NOTHING;
        END LOOP;
        UPDATE stash.redbark_consumer_task SET state=p_data->'state',revision=revision+1,pages=pages+1,
            rows_seen=rows_seen+jsonb_array_length(p_data->'records'),attempts=0,error_code=NULL,request_id=NULL,
            updated_at=now(),status=CASE WHEN (p_data->>'complete')::boolean THEN 'completed' ELSE 'pending' END
            WHERE id=v_task.id;
        RETURN '{}';
    END IF;

    IF p_action='finish' THEN
        IF EXISTS(SELECT 1 FROM stash.redbark_consumer_task WHERE cycle_id=v_cycle.id AND status='pending') THEN
            RETURN jsonb_build_object('status','pending');
        END IF;
        -- Deletions are limited to scopes whose ENTIRE scan and enrichment succeeded.
        -- Tombstones preserve recoverability; unavailable/permission-denied scopes stay intact.
        UPDATE stash.redbark_resource r SET deleted_at=now()
        WHERE r.source_account_id=v_account AND r.seen_cycle<>v_cycle.id AND r.deleted_at IS NULL
        AND EXISTS (SELECT 1 FROM stash.redbark_consumer_task t WHERE t.cycle_id=v_cycle.id
            AND t.kind=r.kind AND t.scope_id=r.scope_id GROUP BY t.kind,t.scope_id
            HAVING bool_and(t.status='completed') AND bool_or(t.reconcile));
        -- A confirmed deleted parent also removes its owned children from active reads.
        UPDATE stash.redbark_resource child SET deleted_at=now()
        WHERE child.source_account_id=v_account AND child.deleted_at IS NULL AND EXISTS(
            SELECT 1 FROM stash.redbark_resource parent WHERE parent.source_account_id=v_account
            AND parent.deleted_at IS NOT NULL AND parent.resource_id=child.scope_id
            AND ((parent.kind='account_item' AND child.kind IN ('balance','account_details','transaction','holding','trade'))
              OR (parent.kind='sync' AND child.kind IN ('sync_run','category_mapping'))
              OR (parent.kind='ruleset' AND child.kind='rule')
              OR (parent.kind='destination' AND child.kind='destination_resource')));
        v_status := CASE WHEN EXISTS(SELECT 1 FROM stash.redbark_consumer_task WHERE cycle_id=v_cycle.id AND status<>'completed') THEN 'partial' ELSE 'succeeded' END;
        UPDATE stash.redbark_consumer_cycle SET status=v_status,finished_at=now() WHERE id=v_cycle.id;
        IF v_status='succeeded' THEN UPDATE stash.user_redbark SET last_synced_at=now() WHERE remote_id=v_account; END IF;
        RETURN jsonb_build_object('status',v_status,'cycle_id',v_cycle.id,
            'tasks',(SELECT count(*) FROM stash.redbark_consumer_task WHERE cycle_id=v_cycle.id),
            'failed',(SELECT count(*) FROM stash.redbark_consumer_task WHERE cycle_id=v_cycle.id AND status='failed'),
            'skipped',(SELECT count(*) FROM stash.redbark_consumer_task WHERE cycle_id=v_cycle.id AND status='skipped'));
    END IF;
    RAISE EXCEPTION 'Unknown consumer action' USING ERRCODE='22023';
END;
$$;


--
-- Name: redbark_resource; Type: TABLE; Schema: stash; Owner: -
--

CREATE TABLE stash.redbark_resource (
    source_account_id text NOT NULL,
    kind text NOT NULL,
    scope_id text DEFAULT ''::text NOT NULL,
    resource_id text NOT NULL,
    payload jsonb NOT NULL,
    seen_cycle uuid NOT NULL,
    observed_at timestamp with time zone DEFAULT now() NOT NULL,
    changed_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    CONSTRAINT redbark_cache_resource_payload_check CHECK ((jsonb_typeof(payload) = 'object'::text))
);


--
-- Name: redbark_project_resource(stash.redbark_resource, text); Type: FUNCTION; Schema: stash; Owner: -
--

CREATE FUNCTION stash.redbark_project_resource(r stash.redbark_resource, p_link_id text DEFAULT NULL::text) RETURNS void
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $_$
declare u stash.user_redbark; target_table text; institution jsonb;
 local_account text; local_institution text; local_category text;
begin
 if r.kind not in ('account','account_item','institution','category','balance','account_details','holding','trade','transaction') then return; end if;
 for u in select * from stash.user_redbark where remote_id=r.source_account_id and (p_link_id is null or id=p_link_id) loop
  if r.kind='account' then
   update stash.user_redbark set payload=r.payload,observed_at=r.observed_at,plan=r.payload->>'plan',status=r.payload->>'status',
    entitlements=r.payload->'entitlements',limits=r.payload->'limits',billing=r.payload->'billing',timezone=r.payload->>'timezone',
    api_version=r.payload->>'api_version',modified_at=r.observed_at where id=u.id;
  elsif r.kind='institution' then
   insert into stash.redbark_institution(user_redbark_id,provider,remote_id,payload,directory_observed_at,observed_at,changed_at,deleted_at)
   values(u.id,r.payload->>'provider',r.payload->>'id',r.payload,r.observed_at,r.observed_at,r.changed_at,r.deleted_at)
   on conflict(user_redbark_id,provider,remote_id) do update set payload=excluded.payload,directory_observed_at=excluded.directory_observed_at,
    observed_at=excluded.observed_at,changed_at=excluded.changed_at,deleted_at=excluded.deleted_at;
  elsif r.kind='account_item' then
   institution:=r.payload->'institution'; local_institution:=null;
   if institution->>'id' is not null then
    insert into stash.redbark_institution(user_redbark_id,provider,remote_id,payload,observed_at,changed_at)
    values(u.id,r.payload->>'provider',institution->>'id',institution,r.observed_at,r.changed_at)
    on conflict(user_redbark_id,provider,remote_id) do update set
     payload=case when redbark_institution.directory_observed_at is null then excluded.payload else redbark_institution.payload end,
     observed_at=case when redbark_institution.directory_observed_at is null then excluded.observed_at else redbark_institution.observed_at end,
     changed_at=case when redbark_institution.directory_observed_at is null and redbark_institution.payload is distinct from excluded.payload then excluded.changed_at else redbark_institution.changed_at end
    returning id into local_institution;
   end if;
   insert into stash.redbark_account(user_redbark_id,remote_id,"user",remote_connection_id,provider,category,name,type,account_number,currency,status,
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
   insert into stash.redbark_category(user_redbark_id,remote_id,payload,parent_id,observed_at,changed_at,deleted_at)
   values(u.id,r.resource_id,r.payload,(select id from stash.redbark_category where user_redbark_id=u.id and remote_id=r.payload->>'parent'),
    r.observed_at,r.changed_at,r.deleted_at)
   on conflict(user_redbark_id,remote_id) do update set payload=excluded.payload,parent_id=excluded.parent_id,
    observed_at=excluded.observed_at,changed_at=excluded.changed_at,deleted_at=excluded.deleted_at returning id into local_category;
   update stash.redbark_category set parent_id=local_category where user_redbark_id=u.id and source_parent_id=r.resource_id and parent_id is distinct from local_category;
   update stash.redbark_transaction set category_id=local_category where user_redbark_id=u.id and source_category_id=r.resource_id and category_id is distinct from local_category;
  else
   if r.payload->>'account' is distinct from r.scope_id then raise exception 'Resource account does not match scope' using errcode='22023'; end if;
   select id into local_account from stash.redbark_account where user_redbark_id=u.id and remote_id=r.scope_id;
   if local_account is null then raise exception 'Resource account is unavailable' using errcode='23503'; end if;
   target_table:='redbark_'||r.kind;
   if r.kind in ('balance','account_details') then
    execute format('insert into stash.%I(user_redbark_id,account_id,payload,observed_at,changed_at,deleted_at) values($1,$2,$3,$4,$5,$6)
     on conflict(user_redbark_id,account_id) do update set payload=excluded.payload,observed_at=excluded.observed_at,changed_at=excluded.changed_at,deleted_at=excluded.deleted_at',target_table)
    using u.id,local_account,r.payload,r.observed_at,r.changed_at,r.deleted_at;
   else
    execute format('insert into stash.%I(user_redbark_id,account_id,remote_id,payload,observed_at,changed_at,deleted_at) values($1,$2,$3,$4,$5,$6,$7)
     on conflict(user_redbark_id,account_id,remote_id) do update set payload=excluded.payload,observed_at=excluded.observed_at,changed_at=excluded.changed_at,deleted_at=excluded.deleted_at',target_table)
    using u.id,local_account,r.resource_id,r.payload,r.observed_at,r.changed_at,r.deleted_at;
    if r.kind='transaction' then
     update stash.redbark_transaction set category_id=(select id from stash.redbark_category where user_redbark_id=u.id and remote_id=r.payload->>'category')
     where user_redbark_id=u.id and account_id=local_account and remote_id=r.resource_id;
    end if;
   end if;
  end if;
 end loop;
end $_$;


--
-- Name: redbark_resource_project_trigger(); Type: FUNCTION; Schema: stash; Owner: -
--

CREATE FUNCTION stash.redbark_resource_project_trigger() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
BEGIN
    PERFORM stash.redbark_project_resource(NEW);
    RETURN NEW;
END;
$$;


--
-- Name: redbark_user_link_trigger(); Type: FUNCTION; Schema: stash; Owner: -
--

CREATE FUNCTION stash.redbark_user_link_trigger() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
DECLARE r stash.redbark_resource;
BEGIN
    IF TG_OP='UPDATE' THEN
        IF NEW.remote_id IS DISTINCT FROM OLD.remote_id OR NEW."user" IS DISTINCT FROM OLD."user" THEN
            RAISE EXCEPTION 'Unlink and create a new Redbark association to change ownership' USING ERRCODE='22023';
        END IF;
        RETURN NEW;
    END IF;
    FOR r IN SELECT * FROM stash.redbark_resource WHERE source_account_id=NEW.remote_id ORDER BY
        CASE kind WHEN 'account' THEN 0 WHEN 'institution' THEN 1 WHEN 'account_item' THEN 2 WHEN 'category' THEN 3 ELSE 4 END LOOP
        PERFORM stash.redbark_project_resource(r,NEW.id);
    END LOOP;
    RETURN NEW;
END;
$$;


--
-- Name: rls_auto_enable(); Type: FUNCTION; Schema: stash; Owner: -
--

CREATE FUNCTION stash.rls_auto_enable() RETURNS event_trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog'
    AS $$
DECLARE
  cmd record;
BEGIN
  FOR cmd IN
    SELECT *
    FROM pg_event_trigger_ddl_commands()
    WHERE command_tag IN ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
      AND object_type IN ('table','partitioned table')
  LOOP
     IF cmd.schema_name IS NOT NULL AND cmd.schema_name IN ('public') AND cmd.schema_name NOT IN ('pg_catalog','information_schema') AND cmd.schema_name NOT LIKE 'pg_toast%' AND cmd.schema_name NOT LIKE 'pg_temp%' THEN
      BEGIN
        EXECUTE format('alter table if exists %s enable row level security', cmd.object_identity);
        RAISE LOG 'rls_auto_enable: enabled RLS on %', cmd.object_identity;
      EXCEPTION
        WHEN OTHERS THEN
          RAISE LOG 'rls_auto_enable: failed to enable RLS on %', cmd.object_identity;
      END;
     ELSE
        RAISE LOG 'rls_auto_enable: skip % (either system schema or not in enforced list: %.)', cmd.object_identity, cmd.schema_name;
     END IF;
  END LOOP;
END;
$$;


--
-- Name: set_updated_at(); Type: FUNCTION; Schema: stash; Owner: -
--

CREATE FUNCTION stash.set_updated_at() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog'
    AS $$
BEGIN
    NEW."updatedAt" := CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$;


--
-- Name: stash_annotate_transaction(text, text, text, text, text, text, boolean); Type: FUNCTION; Schema: stash; Owner: -
--

CREATE FUNCTION stash.stash_annotate_transaction(p_user text, p_connection text, p_account text, p_transaction text, p_category text, p_note text, p_transfer boolean) RETURNS void
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
begin
 if not exists(select 1 from stash.redbark_transaction t join stash.user_redbark u on u.id=t.user_redbark_id join stash.redbark_account a on a.id=t.account_id and a.user_redbark_id=t.user_redbark_id where u."user"=p_user and a."user"=p_user and a.deleted_at is null and t.user_redbark_id=p_connection and t.account_id=p_account and t.id=p_transaction and t.deleted_at is null) then
  raise exception 'Transaction not found' using errcode='P0002';
 end if;
 insert into stash.transaction_annotation("user",user_redbark_id,account_id,transaction_id,category,note,is_transfer)
 values(p_user,p_connection,p_account,p_transaction,p_category,p_note,p_transfer)
 on conflict ("user",user_redbark_id,account_id,transaction_id) do update set category=excluded.category,note=excluded.note,is_transfer=excluded.is_transfer,updated_at=now();
end $$;


--
-- Name: stash_budget_tags_valid(text[]); Type: FUNCTION; Schema: stash; Owner: -
--

CREATE FUNCTION stash.stash_budget_tags_valid(value text[]) RETURNS boolean
    LANGUAGE sql IMMUTABLE
    SET search_path TO ''
    AS $$
    select not exists (select 1 from unnest(value) as tag where tag is null or length(btrim(tag)) not between 1 and 40)
$$;


--
-- Name: stash_decide_recurring(text, text, text, text, text, numeric, text, text, date); Type: FUNCTION; Schema: stash; Owner: -
--

CREATE FUNCTION stash.stash_decide_recurring(p_user text, p_key text, p_decision text, p_name text, p_direction text, p_amount numeric, p_currency text, p_frequency text, p_due date) RETURNS text
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
declare existing stash.recurring_decision; new_id text;
begin
 perform 1 from stash."user" where id=p_user for update;
 if not found then raise exception 'User not found' using errcode='P0002'; end if;
 select * into existing from stash.recurring_decision where "user"=p_user and group_key=p_key;
 if found then return existing.budget_id; end if;
 if p_decision not in ('accepted','dismissed') then raise exception 'Invalid decision' using errcode='22023'; end if;
 if p_decision='accepted' then
  insert into stash.budget("user",name,direction,amount,currency,frequency,next_due)
  values(p_user,p_name,p_direction,p_amount,p_currency,p_frequency,p_due) returning id into new_id;
 end if;
 insert into stash.recurring_decision("user",group_key,decision,budget_id) values(p_user,p_key,p_decision,new_id);
 return new_id;
end $$;


--
-- Name: stash_save_rule(text, text, text, text, text, text, boolean, boolean); Type: FUNCTION; Schema: stash; Owner: -
--

CREATE FUNCTION stash.stash_save_rule(p_user text, p_id text, p_name text, p_pattern text, p_category text, p_direction text, p_transfer boolean, p_enabled boolean) RETURNS void
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
begin
 perform 1 from stash."user" where id=p_user for update;
 if not found then raise exception 'User not found' using errcode='P0002'; end if;
 if exists(select 1 from stash.transaction_rule where id=p_id and "user"<>p_user) then raise exception 'Rule not found' using errcode='P0002'; end if;
 if not exists(select 1 from stash.transaction_rule where id=p_id) and (select count(*) from stash.transaction_rule where "user"=p_user)>=100 then raise exception 'Rule limit reached' using errcode='22023'; end if;
 insert into stash.transaction_rule(id,"user",name,pattern,category,direction,is_transfer,enabled)
 values(p_id,p_user,p_name,p_pattern,p_category,p_direction,p_transfer,p_enabled)
 on conflict(id) do update set name=excluded.name,pattern=excluded.pattern,conditions=null,category=excluded.category,direction=excluded.direction,is_transfer=excluded.is_transfer,enabled=excluded.enabled where transaction_rule."user"=p_user;
 if not found then raise exception 'Rule not found' using errcode='P0002'; end if;
end $$;


--
-- Name: stash_transaction_category_available(text, text); Type: FUNCTION; Schema: stash; Owner: -
--

CREATE FUNCTION stash.stash_transaction_category_available(p_user text, p_name text) RETURNS boolean
    LANGUAGE sql STABLE
    SET search_path TO ''
    AS $$
    select exists(select 1 from stash.stash_transaction_category_names(p_user) as category(name) where name=p_name);
$$;


--
-- Name: stash_transaction_category_names(text); Type: FUNCTION; Schema: stash; Owner: -
--

CREATE FUNCTION stash.stash_transaction_category_names(p_user text) RETURNS SETOF text
    LANGUAGE sql STABLE
    SET search_path TO ''
    AS $$
 with recursive available as (
  select c.user_redbark_id,c.id,c.name from stash.redbark_category c
  join stash.user_redbark u on u.id=c.user_redbark_id and u."user"=p_user
  where c.parent_id is null and c.source_parent_id is null and c.deleted_at is null and c.archived is not true
   and length(trim(c.name))>0 and length(c.name)<=100
  union all
  select c.user_redbark_id,c.id,c.name from stash.redbark_category c
  join available parent on parent.user_redbark_id=c.user_redbark_id and parent.id=c.parent_id
  where c.deleted_at is null and c.archived is not true and length(trim(c.name))>0 and length(c.name)<=100
 ) select distinct c.name from available c where not exists(
  select 1 from stash.redbark_category child where child.user_redbark_id=c.user_redbark_id and child.parent_id=c.id and child.deleted_at is null);
$$;


--
-- Name: stash_transaction_feed(text, text[], text, text, jsonb, integer, integer); Type: FUNCTION; Schema: stash; Owner: -
--

CREATE FUNCTION stash.stash_transaction_feed(p_user text, p_accounts text[] DEFAULT '{}'::text[], p_direction text DEFAULT 'any'::text, p_search text DEFAULT ''::text, p_selection jsonb DEFAULT NULL::jsonb, p_page integer DEFAULT 1, p_limit integer DEFAULT 50) RETURNS jsonb
    LANGUAGE plpgsql STABLE
    SET search_path TO ''
    SET statement_timeout TO '12s'
    SET lock_timeout TO '2s'
    SET jit TO 'off'
    AS $_$
DECLARE v_result jsonb;
BEGIN
    IF p_user IS NULL OR length(p_user) NOT BETWEEN 1 AND 200
        OR p_page IS NULL OR p_page < 1 OR p_page > 1000000
        OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 200
        OR p_direction IS NULL OR p_direction NOT IN ('any','income','expense')
        OR p_search IS NULL OR length(p_search) > 100
        OR p_accounts IS NULL OR cardinality(p_accounts) > 100
        OR EXISTS (SELECT 1 FROM unnest(p_accounts) a WHERE a IS NULL OR length(a) NOT BETWEEN 1 AND 200)
    THEN RAISE EXCEPTION 'Invalid transaction feed selection' USING ERRCODE='22023'; END IF;
    IF p_selection IS NOT NULL THEN
        IF jsonb_typeof(p_selection) <> 'array' THEN
            RAISE EXCEPTION 'Invalid transaction feed selection' USING ERRCODE='22023';
        END IF;
        IF jsonb_array_length(p_selection) > 10000 OR EXISTS (
            SELECT 1 FROM jsonb_array_elements(p_selection) item
            WHERE jsonb_typeof(item) <> 'object'
                OR coalesce(length(item->>'id'),0) NOT BETWEEN 1 AND 200
                OR coalesce(length(item->>'user_redbark_id'),0) NOT BETWEEN 1 AND 200
                OR coalesce(length(item->>'account_id'),0) NOT BETWEEN 1 AND 200
        ) THEN RAISE EXCEPTION 'Invalid transaction feed selection' USING ERRCODE='22023'; END IF;
    END IF;
    WITH accounts AS MATERIALIZED (
        SELECT a.id, a.user_redbark_id,
            regexp_replace(a.account_number, '[^0-9]', '', 'g') AS number,
            count(*) OVER (PARTITION BY regexp_replace(a.account_number, '[^0-9]', '', 'g')) AS number_owners
        FROM stash.redbark_account a
        JOIN stash.user_redbark u ON u.id=a.user_redbark_id AND u."user"=p_user
        WHERE a."user"=p_user AND a.deleted_at IS NULL
    ), owned AS MATERIALIZED (
        SELECT t.id,t.user_redbark_id,t.account_id,t.date,t.description,t.reference,
            t.amount,t.currency,t.status,t.merchant_id,t.merchant_name,t.category_id,
            a.number,a.number_owners,
            CASE
                WHEN t.date ~ '^\d{4}-\d{2}-\d{2}$'
                    AND pg_catalog.pg_input_is_valid(t.date || 'T00:00:00+08:00','pg_catalog.timestamptz')
                    THEN (t.date || 'T00:00:00+08:00')::timestamptz
                WHEN t.date ~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$'
                    AND pg_catalog.pg_input_is_valid(t.date,'pg_catalog.timestamptz')
                    THEN t.date::timestamptz
            END AS instant,
            upper(t.currency) AS pair_currency,
            CASE WHEN strpos(upper(t.description),'TRANSFER')>0
                THEN substring(upper(t.description) FROM '\mTRANSFER\s+([0-9]{6,})\M')
            END AS token,
            nullif(btrim(t.reference),'') AS pair_reference,
            CASE WHEN strpos(upper(t.description),'TO')>0
                THEN regexp_replace(substring(upper(t.description) FROM '\mTO\s+([0-9][0-9 -]{5,})'), '[^0-9]', '', 'g')
            END AS to_number,
            CASE WHEN strpos(upper(t.description),'FROM')>0
                THEN regexp_replace(substring(upper(t.description) FROM '\mFROM\s+([0-9][0-9 -]{5,})'), '[^0-9]', '', 'g')
            END AS from_number
        FROM stash.redbark_transaction t
        JOIN accounts a ON a.id=t.account_id AND a.user_redbark_id=t.user_redbark_id
        WHERE t.deleted_at IS NULL
    ), eligible AS MATERIALIZED (
        SELECT id,user_redbark_id,account_id,amount,pair_currency,token,pair_reference,
            to_number,from_number,number,number_owners,
            (instant AT TIME ZONE 'Australia/Perth')::date AS day
        FROM owned WHERE status='posted' AND amount<>0 AND instant IS NOT NULL
            AND pair_currency ~ '^[A-Z]{3}$'
    ), candidates AS MATERIALIZED (
        SELECT o.user_redbark_id AS out_connection,o.account_id AS out_account,o.id AS out_id,
            i.user_redbark_id AS in_connection,i.account_id AS in_account,i.id AS in_id,
            count(*) OVER (PARTITION BY o.user_redbark_id,o.account_id,o.id) AS outgoing_candidates,
            count(*) OVER (PARTITION BY i.user_redbark_id,i.account_id,i.id) AS incoming_candidates
        FROM eligible o JOIN eligible i
            ON i.amount=-o.amount AND i.pair_currency=o.pair_currency
            AND i.day BETWEEN o.day-3 AND o.day+3
            AND (i.user_redbark_id,i.account_id)<>(o.user_redbark_id,o.account_id)
        WHERE o.amount<0 AND i.amount>0 AND (
            (o.token IS NOT NULL AND o.token=i.token)
            OR (length(o.pair_reference)>=8 AND length(i.pair_reference)>=8
                AND o.pair_reference ~ '[0-9]{6}' AND i.pair_reference ~ '[0-9]{6}'
                AND (starts_with(o.pair_reference,i.pair_reference) OR starts_with(i.pair_reference,o.pair_reference)))
            OR (length(o.to_number)>=6 AND o.to_number=i.number AND i.number_owners=1)
            OR (length(i.from_number)>=6 AND i.from_number=o.number AND o.number_owners=1)
        )
    ), confirmed AS MATERIALIZED (
        SELECT * FROM candidates WHERE outgoing_candidates=1 AND incoming_candidates=1
    ), selection AS MATERIALIZED (
        SELECT s.user_redbark_id,s.account_id,s.id
        FROM jsonb_to_recordset(coalesce(p_selection,'[]')) AS s(user_redbark_id text,account_id text,id text)
    ), selected AS MATERIALIZED (
        SELECT o.id,o.user_redbark_id,o.account_id,o.date,o.description,o.reference,
            o.amount,o.currency,o.status,o.merchant_id,o.merchant_name,o.category_id,o.instant
        FROM owned o
        WHERE (cardinality(p_accounts)=0 OR o.account_id=ANY(p_accounts))
            AND (p_direction='any' OR (p_direction='income' AND o.amount>0) OR (p_direction='expense' AND o.amount<0))
            AND (p_search='' OR strpos(lower(coalesce(o.description,'')),lower(p_search))>0
                OR strpos(lower(coalesce(o.reference,'')),lower(p_search))>0
                OR strpos(lower(coalesce(o.merchant_name,'')),lower(p_search))>0
                OR EXISTS (SELECT 1 FROM stash.merchant m WHERE m.id=o.merchant_id
                    AND strpos(lower(coalesce(m.identity->>'brand','')),lower(p_search))>0))
            AND (p_selection IS NULL OR EXISTS (SELECT 1 FROM selection s
                WHERE (s.user_redbark_id,s.account_id,s.id)=(o.user_redbark_id,o.account_id,o.id)))
    ), pairs AS MATERIALIZED (
        SELECT c.* FROM confirmed c
        JOIN selected o ON (o.user_redbark_id,o.account_id,o.id)=(c.out_connection,c.out_account,c.out_id)
        JOIN selected i ON (i.user_redbark_id,i.account_id,i.id)=(c.in_connection,c.in_account,c.in_id)
    ), entries AS MATERIALIZED (
        SELECT o.*, p.in_id,p.in_connection,p.in_account
        FROM selected o
        LEFT JOIN pairs p ON (o.user_redbark_id,o.account_id,o.id)=(p.out_connection,p.out_account,p.out_id)
        WHERE NOT EXISTS (SELECT 1 FROM pairs p
            WHERE (o.user_redbark_id,o.account_id,o.id)=(p.in_connection,p.in_account,p.in_id))
    ), totals AS (
        SELECT (SELECT count(*) FROM selected) AS total,count(*) AS total_entries,
            least(p_page,greatest(1,ceil(count(*)::numeric/p_limit)::integer)) AS page FROM entries
    ), paged_entries AS MATERIALIZED (
        -- Limiting before window numbering enables top-N sorting for early pages.
        SELECT e.* FROM entries e
        ORDER BY (e.status='pending') DESC NULLS LAST,e.instant DESC NULLS LAST,e.user_redbark_id,e.account_id,e.id
        OFFSET ((SELECT page FROM totals)-1)*p_limit LIMIT p_limit
    ), page AS MATERIALIZED (
        SELECT e.*,row_number() OVER (
            ORDER BY (e.status='pending') DESC NULLS LAST,e.instant DESC NULLS LAST,
                e.user_redbark_id,e.account_id,e.id
        ) + ((SELECT page FROM totals)-1)*p_limit AS position
        FROM paged_entries e
    ), rows AS (
        SELECT p.position,0 AS leg,p.id,p.user_redbark_id,p.account_id,p.date,p.description,
            p.merchant_name,p.merchant_id,p.amount,p.currency,p.status,p.category_id,
            p.in_id AS transfer_counterpart_id,p.in_connection AS transfer_counterpart_connection_id,
            p.in_account AS transfer_counterpart_account_id
        FROM page p
        UNION ALL
        SELECT p.position,1,i.id,i.user_redbark_id,i.account_id,i.date,i.description,
            i.merchant_name,i.merchant_id,i.amount,i.currency,i.status,i.category_id,
            p.id,p.user_redbark_id,p.account_id
        FROM page p JOIN selected i ON (i.user_redbark_id,i.account_id,i.id)=(p.in_connection,p.in_account,p.in_id)
    ), presented AS (
        SELECT r.*,
            CASE WHEN r.amount<0 THEN c.in_account ELSE c.out_account END AS presentation_transfer_account_id,
            CASE WHEN r.amount<0 THEN c.in_connection ELSE c.out_connection END AS presentation_transfer_connection_id
        FROM rows r LEFT JOIN confirmed c
            ON (r.user_redbark_id,r.account_id,r.id)=(c.out_connection,c.out_account,c.out_id)
                OR (r.user_redbark_id,r.account_id,r.id)=(c.in_connection,c.in_account,c.in_id)
    )
    SELECT jsonb_build_object('total',t.total,'totalEntries',t.total_entries,'page',t.page,
        'rows',coalesce((SELECT jsonb_agg(to_jsonb(r)-'position'-'leg' ORDER BY r.position,r.leg) FROM presented r),'[]'::jsonb))
    INTO v_result FROM totals t;
    RETURN v_result;
END;
$_$;


--
-- Name: stash_transaction_feed_instant(text); Type: FUNCTION; Schema: stash; Owner: -
--

CREATE FUNCTION stash.stash_transaction_feed_instant(p_date text) RETURNS timestamp with time zone
    LANGUAGE plpgsql IMMUTABLE STRICT
    SET search_path TO ''
    AS $_$
BEGIN
    IF p_date ~ '^\d{4}-\d{2}-\d{2}$' THEN
        RETURN (p_date || 'T00:00:00+08:00')::timestamptz;
    ELSIF p_date ~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$' THEN
        RETURN p_date::timestamptz;
    END IF;
    RETURN NULL;
EXCEPTION WHEN invalid_datetime_format OR datetime_field_overflow THEN
    RETURN NULL;
END;
$_$;


--
-- Name: stash_validate_transaction_category(); Type: FUNCTION; Schema: stash; Owner: -
--

CREATE FUNCTION stash.stash_validate_transaction_category() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
begin
    if TG_OP='UPDATE' then
        if new."user" is not distinct from old."user" and new.category is not distinct from old.category then
            return null;
        end if;
    end if;
    if not stash.stash_transaction_category_available(new."user",new.category) then
        raise exception 'Choose an available category from the list' using errcode='23514';
    end if;
    return null;
end;
$$;


--
-- Name: stripe_authorize_attempt(text); Type: FUNCTION; Schema: stash; Owner: -
--

CREATE FUNCTION stash.stripe_authorize_attempt(p_user text) RETURNS void
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$ begin
 perform stash.income_require_owner(p_user);perform pg_advisory_xact_lock(hashtextextended('income:'||p_user,0));
 if (select count(*) from stash.stripe_attempt where "user"=p_user and kind='authorize' and created_at>now()-interval '1 minute')>=5 then raise exception using errcode='P0001',message='Too many Stripe requests'; end if;
 delete from stash.stripe_attempt where "user"=p_user and created_at<now()-interval '1 day';
 insert into stash.stripe_attempt("user",kind) values(p_user,'authorize');
end $$;


--
-- Name: stripe_cache_rows(text, uuid, jsonb, boolean); Type: FUNCTION; Schema: stash; Owner: -
--

CREATE FUNCTION stash.stripe_cache_rows(p_connection text, p_lease uuid, p_transactions jsonb, p_pending_only boolean DEFAULT false) RETURNS void
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $_$
declare connection stash.stripe_connection; item jsonb; pair record; begin
 select * into connection from stash.stripe_connection where id=p_connection and lease_token=p_lease and lease_until>now() and disabled_at is null for update;
 if not found or not exists(select 1 from stash.user_preferences where "user"=connection."user" and is_stripe_integration_enabled and stripe_api_key like 'stash:v1:%') then raise exception using errcode='P0001',message='Stripe sync lease is unavailable'; end if;
 if p_pending_only is null or p_transactions is null or jsonb_typeof(p_transactions)<>'array' or jsonb_array_length(p_transactions)>(case when p_pending_only then 1 else 200 end) or octet_length(p_transactions::text)>4194304 then raise exception using errcode='P0001',message='Stripe cache batch is invalid'; end if;
 for item in select value from jsonb_array_elements(p_transactions) loop
  if jsonb_typeof(item) is distinct from 'object' or jsonb_typeof(item->'metadata') is distinct from 'object' or (select count(*) from jsonb_each(item->'metadata'))>50 then raise exception using errcode='P0001',message='Stripe cache row is invalid'; end if;
  for pair in select * from jsonb_each(item->'metadata') loop
   if length(pair.key)>40 or jsonb_typeof(pair.value)<>'string' or length(pair.value#>>'{}')>500 then raise exception using errcode='P0001',message='Stripe metadata is invalid'; end if;
  end loop;
  if jsonb_typeof(item->'amount') is distinct from 'number' or jsonb_typeof(item->'fee') is distinct from 'number' or jsonb_typeof(item->'net') is distinct from 'number' or item->>'amount'!~'^-?[0-9]+$' or item->>'fee'!~'^-?[0-9]+$' or item->>'net'!~'^-?[0-9]+$' or item->>'date'!~'^\d{4}-\d{2}-\d{2}T' then raise exception using errcode='P0001',message='Stripe cache row is invalid'; end if;
  if p_pending_only and not exists(select 1 from stash.stripe_transaction where connection_id=connection.id and "user"=connection."user" and remote_id=item->>'id') then raise exception using errcode='P0001',message='Stripe pending receipt is unavailable'; end if;
  insert into stash.stripe_transaction(connection_id,"user",remote_id,date,amount,fee,net,currency,status,type,reporting_category,source_id,customer_id,description,metadata)
  values(connection.id,connection."user",item->>'id',(item->>'date')::timestamptz,(item->>'amount')::bigint,(item->>'fee')::bigint,(item->>'net')::bigint,upper(item->>'currency'),item->>'status',item->>'type',item->>'reporting_category',item->>'source_id',item->>'customer_id',item->>'description',item->'metadata')
  on conflict(connection_id,remote_id) do update set date=excluded.date,amount=excluded.amount,fee=excluded.fee,net=excluded.net,currency=excluded.currency,status=excluded.status,type=excluded.type,reporting_category=excluded.reporting_category,source_id=excluded.source_id,customer_id=excluded.customer_id,description=excluded.description,metadata=excluded.metadata,observed_at=now() where not p_pending_only or stripe_transaction.status='pending';
 end loop;
end $_$;


--
-- Name: stripe_checkpoint(text, uuid, jsonb, text, boolean); Type: FUNCTION; Schema: stash; Owner: -
--

CREATE FUNCTION stash.stripe_checkpoint(p_connection text, p_lease uuid, p_transactions jsonb, p_cursor text DEFAULT NULL::text, p_complete boolean DEFAULT false) RETURNS void
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$ begin
 if p_complete is null or length(p_cursor)>128 or p_complete and p_cursor is not null or not p_complete and (p_cursor is null or length(p_cursor)=0) then raise exception using errcode='P0001',message='Stripe cache batch is invalid'; end if;
 perform stash.stripe_cache_rows(p_connection,p_lease,p_transactions,false);
 update stash.stripe_connection set sync_cursor=case when p_complete then null else p_cursor end,sync_from=case when p_complete then greatest(0,sync_until-604800) else sync_from end,sync_until=case when p_complete then null else sync_until end,next_sync_at=case when p_complete then now()+interval '1 hour' else now() end,lease_until=now()+interval '2 minutes',last_success_at=case when p_complete then now() else last_success_at end,last_error_code=null,failure_count=0 where id=p_connection and lease_token=p_lease;
end $$;


--
-- Name: stripe_claim(integer); Type: FUNCTION; Schema: stash; Owner: -
--

CREATE FUNCTION stash.stripe_claim(p_limit integer DEFAULT 5) RETURNS jsonb
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
declare connection stash.stripe_connection; credential text; result jsonb:='[]'; begin
 if p_limit is null or p_limit<1 or p_limit>5 then raise exception using errcode='22023',message='Invalid Stripe claim limit'; end if;
 for connection in select c.* from stash.stripe_connection c join stash.user_preferences p on p."user"=c."user" where c.disabled_at is null and p.is_stripe_integration_enabled and p.stripe_api_key like 'stash:v1:%' and c.next_sync_at<=now() and (c.lease_until is null or c.lease_until<=now()) order by c.next_sync_at,c.id for update of c skip locked limit p_limit loop
  update stash.stripe_connection set lease_token=gen_random_uuid(),lease_until=now()+interval '2 minutes',sync_until=coalesce(sync_until,floor(extract(epoch from now()))::bigint) where id=connection.id returning * into connection;
  select stripe_api_key into credential from stash.user_preferences where "user"=connection."user";
  result:=result||jsonb_build_array(to_jsonb(connection)||jsonb_build_object('encrypted_key',credential));
 end loop;
 return result;
end $$;


--
-- Name: stripe_connect(text, text, text, boolean, text); Type: FUNCTION; Schema: stash; Owner: -
--

CREATE FUNCTION stash.stripe_connect(p_user text, p_account_id text, p_name text, p_livemode boolean, p_encrypted_key text) RETURNS text
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
declare result_id text; begin
 perform stash.income_require_owner(p_user);perform pg_advisory_xact_lock(hashtextextended('income:'||p_user,0));
 if p_encrypted_key is null or p_encrypted_key not like 'stash:v1:%' or length(p_encrypted_key)>8192 or p_livemode is null then raise exception using errcode='P0001',message='Stripe credential is invalid'; end if;
 insert into stash.user_preferences("user",is_stripe_integration_enabled,stripe_api_key) values(p_user,true,p_encrypted_key) on conflict("user") do update set is_stripe_integration_enabled=true,stripe_api_key=excluded.stripe_api_key,modified_at=now();
 update stash.stripe_connection set disabled_at=now(),lease_token=null,lease_until=null where "user"=p_user and (remote_id<>p_account_id or livemode<>p_livemode);
 insert into stash.stripe_connection("user",remote_id,name,livemode) values(p_user,p_account_id,p_name,p_livemode) on conflict("user",remote_id,livemode) do update set name=excluded.name,disabled_at=null,last_error_code=null,failure_count=0,next_sync_at=now(),lease_token=null,lease_until=null returning id into result_id;
 return result_id;
end $$;


--
-- Name: stripe_disconnect(text, text); Type: FUNCTION; Schema: stash; Owner: -
--

CREATE FUNCTION stash.stripe_disconnect(p_user text, p_connection text) RETURNS void
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$ begin
 perform stash.income_require_owner(p_user);perform pg_advisory_xact_lock(hashtextextended('income:'||p_user,0));
 if not exists(select 1 from stash.stripe_connection where id=p_connection and "user"=p_user) then raise exception using errcode='P0001',message='Stripe connection is unavailable'; end if;
 update stash.user_preferences set is_stripe_integration_enabled=false,stripe_api_key=null,modified_at=now() where "user"=p_user;
 update stash.stripe_connection set disabled_at=coalesce(disabled_at,now()),lease_token=null,lease_until=null where "user"=p_user;
end $$;


--
-- Name: stripe_fail(text, uuid, text); Type: FUNCTION; Schema: stash; Owner: -
--

CREATE FUNCTION stash.stripe_fail(p_connection text, p_lease uuid, p_code text) RETURNS void
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
declare safe_code text:=case when p_code in ('stripe_credentials','stripe_permissions','stripe_rate_limited','stripe_unavailable','stripe_invalid_response','stripe_timeout','stripe_sync_failed') then p_code else 'stripe_sync_failed' end; begin
 update stash.stripe_connection set last_error_code=safe_code,failure_count=least(failure_count+1,1000000),next_sync_at=now()+make_interval(secs=>least(3600,60*power(2,least(failure_count,6)))::integer),lease_token=null,lease_until=null where id=p_connection and lease_token=p_lease and lease_until>now() and disabled_at is null;
 if not found then raise exception using errcode='P0001',message='Stripe sync lease is unavailable'; end if;
end $$;


--
-- Name: stripe_major(numeric, text); Type: FUNCTION; Schema: stash; Owner: -
--

CREATE FUNCTION stash.stripe_major(p_amount numeric, p_currency text) RETURNS numeric
    LANGUAGE sql IMMUTABLE STRICT
    SET search_path TO ''
    AS $$
 select case
 when upper(p_currency)=any(array['BIF','CLP','DJF','GNF','JPY','KMF','KRW','MGA','PYG','RWF','VND','VUV','XAF','XOF','XPF']) then p_amount
 when upper(p_currency)=any(array['USD','AED','AFN','ALL','AMD','ANG','AOA','ARS','AUD','AWG','AZN','BAM','BBD','BDT','BMD','BND','BOB','BRL','BSD','BWP','BYN','BZD','CAD','CDF','CHF','CNY','COP','CRC','CVE','CZK','DKK','DOP','DZD','EGP','ETB','EUR','FJD','FKP','GBP','GEL','GIP','GMD','GTQ','GYD','HKD','HNL','HTG','HUF','IDR','ILS','INR','ISK','JMD','KES','KGS','KHR','KYD','KZT','LAK','LBP','LKR','LRD','LSL','MAD','MDL','MKD','MMK','MNT','MOP','MUR','MVR','MWK','MXN','MYR','MZN','NAD','NGN','NIO','NOK','NPR','NZD','PAB','PEN','PGK','PHP','PKR','PLN','QAR','RON','RSD','RUB','SAR','SBD','SCR','SEK','SGD','SHP','SLE','SOS','SRD','STD','SZL','THB','TJS','TOP','TRY','TTD','TWD','TZS','UAH','UGX','UYU','UZS','WST','XCD','XCG','YER','ZAR','ZMW']) then p_amount/100
 else null end;
$$;


--
-- Name: stripe_refresh_pending(text, uuid, jsonb); Type: FUNCTION; Schema: stash; Owner: -
--

CREATE FUNCTION stash.stripe_refresh_pending(p_connection text, p_lease uuid, p_transactions jsonb) RETURNS void
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$ begin
 perform stash.stripe_cache_rows(p_connection,p_lease,p_transactions,true);
end $$;


--
-- Name: stripe_release(text, uuid); Type: FUNCTION; Schema: stash; Owner: -
--

CREATE FUNCTION stash.stripe_release(p_connection text, p_lease uuid) RETURNS void
    LANGUAGE sql
    SET search_path TO ''
    AS $$
 update stash.stripe_connection set lease_token=null,lease_until=null where id=p_connection and lease_token=p_lease and lease_until>now();
$$;


--
-- Name: stripe_request_sync(text, text); Type: FUNCTION; Schema: stash; Owner: -
--

CREATE FUNCTION stash.stripe_request_sync(p_user text, p_connection text) RETURNS void
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$ begin
 perform stash.income_require_owner(p_user);perform pg_advisory_xact_lock(hashtextextended('income:'||p_user,0));
 if not exists(select 1 from stash.stripe_connection where id=p_connection and "user"=p_user and disabled_at is null) then raise exception using errcode='P0001',message='Stripe connection is unavailable'; end if;
 if exists(select 1 from stash.stripe_attempt where "user"=p_user and kind='sync' and created_at>now()-interval '1 minute') then return; end if;
 update stash.stripe_connection set next_sync_at=least(next_sync_at,now()+interval '5 seconds') where id=p_connection and "user"=p_user and disabled_at is null and exists(select 1 from stash.user_preferences where "user"=p_user and is_stripe_integration_enabled and stripe_api_key like 'stash:v1:%');
 if not found then raise exception using errcode='P0001',message='Stripe connection is unavailable'; end if;
 insert into stash.stripe_attempt("user",kind) values(p_user,'sync');
end $$;


--
-- Name: sync_budget_payee_name(); Type: FUNCTION; Schema: stash; Owner: -
--

CREATE FUNCTION stash.sync_budget_payee_name() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
begin
    if NEW.name is distinct from OLD.name then
        update stash.budget_assignment set merchant=NEW.name, updated_at=now()
        where "user"=NEW."user" and payee_id=NEW.id;
    end if;
    return null;
end;
$$;


--
-- Name: to_base32(numeric, integer); Type: FUNCTION; Schema: stash; Owner: -
--

CREATE FUNCTION stash.to_base32(n numeric, width integer) RETURNS text
    LANGUAGE plpgsql IMMUTABLE STRICT
    SET search_path TO 'pg_catalog'
    AS $$
DECLARE
  alphabet text := '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  res text := '';
  rem int;
BEGIN
  WHILE n > 0 LOOP
    rem := mod(n, 32)::int;
    -- Prepend the corresponding Base32 character
    res := substr(alphabet, rem + 1, 1) || res;
    n := floor(n / 32);
  END LOOP;
  -- Pad with '0' to ensure the string has the desired width
  WHILE char_length(res) < width LOOP
    res := '0' || res;
  END LOOP;
  RETURN res;
END;
$$;


--
-- Name: transaction_rule_conditions_valid(jsonb); Type: FUNCTION; Schema: stash; Owner: -
--

CREATE FUNCTION stash.transaction_rule_conditions_valid(p_conditions jsonb) RETURNS boolean
    LANGUAGE plpgsql IMMUTABLE PARALLEL SAFE
    SET search_path TO ''
    AS $$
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


--
-- Name: transaction_rule_matches(text, text, jsonb); Type: FUNCTION; Schema: stash; Owner: -
--

CREATE FUNCTION stash.transaction_rule_matches(p_text text, p_pattern text, p_conditions jsonb) RETURNS boolean
    LANGUAGE plpgsql IMMUTABLE PARALLEL SAFE
    SET search_path TO ''
    AS $$
declare
 condition_group jsonb; haystack text:=lower(coalesce(p_text,''));
 whitespace constant text:=U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF';
begin
 if p_conditions is null or p_conditions='null'::jsonb then
  return coalesce(length(p_pattern)>0 and strpos(haystack,lower(p_pattern))>0,false);
 end if;
 -- Validate the entire payload before matching any group: malformed alternatives fail closed.
 if not stash.transaction_rule_conditions_valid(p_conditions) then return false; end if;
 for condition_group in select value from jsonb_array_elements(p_conditions) loop
  if not exists (
   select 1 from jsonb_array_elements_text(condition_group) phrase(value)
   where strpos(haystack,lower(btrim(phrase.value,whitespace)))=0
  ) then return true; end if;
 end loop;
 return false;
end $$;


--
-- Name: valid_bank_loan_terms(jsonb); Type: FUNCTION; Schema: stash; Owner: -
--

CREATE FUNCTION stash.valid_bank_loan_terms(payload jsonb) RETURNS jsonb
    LANGUAGE plpgsql IMMUTABLE
    SET search_path TO 'pg_catalog'
    AS $$
declare
    loan jsonb := payload->'loan_details';
    rate numeric := stash.loan_term_decimal(payload->>'lending_rate',1);
    minimum numeric := stash.loan_term_decimal(loan->>'min_instalment_amount',1000000000000);
    original numeric := stash.loan_term_decimal(loan->>'original_loan_amount',1000000000000);
    frequency text;
    rate_type text;
    started date := stash.loan_term_date(loan->>'original_start_date');
    ended date := stash.loan_term_date(loan->>'loan_end_date');
    rates jsonb := case when jsonb_typeof(payload->'lending_rates')='array' then payload->'lending_rates' else '[]'::jsonb end;
begin
    frequency := case loan->>'repayment_frequency' when 'P1W' then 'week' when 'P2W' then 'fortnight' when 'P1M' then 'month' when 'P3M' then 'quarter' when 'P1Y' then 'year' end;
    if minimum <> round(minimum,2) then minimum := null; end if;
    if original <> round(original,2) then original := null; end if;
    if minimum is null or frequency is null then minimum := null; frequency := null; end if;
    if ended < started then ended := null; end if;
    select entry->>'rate_type' into rate_type from jsonb_array_elements(rates) entry
    where stash.loan_term_decimal(entry->>'rate',1)=rate or jsonb_array_length(rates)=1
    order by (stash.loan_term_decimal(entry->>'rate',1)=rate) desc nulls last limit 1;
    return jsonb_strip_nulls(jsonb_build_object(
        'interestRate',round(rate*100,8), 'startBalance',original, 'startDate',started, 'endDate',ended,
        'minimumPayment',minimum,'frequency',frequency,
        'repaymentType',case when loan->>'repayment_type' in ('PRINCIPAL_AND_INTEREST','INTEREST_ONLY') then loan->>'repayment_type' end,
        'rateType',case when rate_type in ('FIXED','VARIABLE') then rate_type end
    ));
end $$;


--
-- Name: wealth_bank_major(numeric, text); Type: FUNCTION; Schema: stash; Owner: -
--

CREATE FUNCTION stash.wealth_bank_major(p_amount numeric, p_currency text) RETURNS numeric
    LANGUAGE sql IMMUTABLE STRICT
    SET search_path TO ''
    AS $$
 select case when p_amount>'-Infinity'::numeric and p_amount<'Infinity'::numeric and p_amount=trunc(p_amount) then
  p_amount / case
   when upper(p_currency)=any(string_to_array('BIF,CLP,DJF,GNF,ISK,JPY,KMF,KRW,PYG,RWF,UGX,UYI,VND,VUV,XAF,XOF,XPF',',')) then 1
   when upper(p_currency)=any(string_to_array('BHD,IQD,JOD,KWD,LYD,OMR,TND',',')) then 1000
   when upper(p_currency)=any(string_to_array('CLF,UYW',',')) then 10000
   when upper(p_currency)=any(string_to_array('AED,AFN,ALL,AMD,AOA,ARS,AUD,AWG,AZN,BAM,BBD,BDT,BMD,BND,BOB,BOV,BRL,BSD,BTN,BWP,BYN,BZD,CAD,CDF,CHE,CHF,CHW,CNY,COP,COU,CRC,CUP,CVE,CZK,DKK,DOP,DZD,EGP,ERN,ETB,EUR,FJD,FKP,GBP,GEL,GHS,GIP,GMD,GTQ,GYD,HKD,HNL,HTG,HUF,IDR,ILS,INR,IRR,JMD,KES,KGS,KHR,KPW,KYD,KZT,LAK,LBP,LKR,LRD,LSL,MAD,MDL,MGA,MKD,MMK,MNT,MOP,MRU,MUR,MVR,MWK,MXN,MXV,MYR,MZN,NAD,NGN,NIO,NOK,NPR,NZD,PAB,PEN,PGK,PHP,PKR,PLN,QAR,RON,RSD,RUB,SAR,SBD,SCR,SDG,SEK,SGD,SHP,SLE,SOS,SRD,SSP,STN,SVC,SYP,SZL,THB,TJS,TMT,TOP,TRY,TTD,TWD,TZS,UAH,USD,USN,UYU,UZS,VED,VES,WST,XAD,XCD,XCG,YER,ZAR,ZMW,ZWG',',')) then 100
  end
 end;
$$;


--
-- Name: wealth_capture_daily_snapshots(integer); Type: FUNCTION; Schema: stash; Owner: -
--

CREATE FUNCTION stash.wealth_capture_daily_snapshots(p_limit integer DEFAULT 100) RETURNS jsonb
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
declare candidate record; v_today date:=(now() at time zone 'Australia/Perth')::date; captured integer:=0; failures integer:=0; v_code text;
begin
 if p_limit is null or p_limit<1 or p_limit>500 then raise exception 'Invalid batch limit' using errcode='22023'; end if;
 if not pg_try_advisory_xact_lock(hashtextextended('wealth:daily-snapshots',0)) then return jsonb_build_object('captured',0,'failed',0,'status','busy'); end if;
 for candidate in
  select u.id from stash."user" u
  left join stash.wealth_snapshot_job j on j."user"=u.id
  where not exists(select 1 from stash.wealth_snapshot s where s."user"=u.id and s.date=v_today and s.currency='AUD')
   and (j.last_attempt_at is null or j.last_attempt_at<now()-interval '30 minutes')
   and (exists(select 1 from stash.redbark_account a where a."user"=u.id and a.deleted_at is null)
    or exists(select 1 from stash.asset_dto a where a."user"=u.id)
    or exists(select 1 from stash.liability_dto l where l."user"=u.id)
    or exists(select 1 from stash.holding h where h."user"=u.id)
    or exists(select 1 from stash.super_account s where s."user"=u.id))
  order by j.last_attempt_at nulls first,u.id limit p_limit
 loop
  begin
   perform stash.wealth_command(candidate.id,jsonb_build_object('action','snapshot.create','requestId',gen_random_uuid(),'date',v_today));
   captured:=captured+1;
   insert into stash.wealth_snapshot_job("user",last_attempt_at,snapshot_date,status) values(candidate.id,now(),v_today,'complete')
   on conflict("user") do update set last_attempt_at=excluded.last_attempt_at,snapshot_date=excluded.snapshot_date,status='complete',error_code=null;
  exception when others then
   get stacked diagnostics v_code=returned_sqlstate;
   failures:=failures+1;
   insert into stash.wealth_snapshot_job("user",last_attempt_at,snapshot_date,status,error_code) values(candidate.id,now(),v_today,'failed',v_code)
   on conflict("user") do update set last_attempt_at=excluded.last_attempt_at,snapshot_date=excluded.snapshot_date,status='failed',error_code=excluded.error_code;
  end;
 end loop;
 return jsonb_build_object('captured',captured,'failed',failures,'status',case when captured+failures=p_limit then 'pending' else 'complete' end);
end $$;


--
-- Name: wealth_command(text, jsonb); Type: FUNCTION; Schema: stash; Owner: -
--

CREATE FUNCTION stash.wealth_command(p_user text, p_command jsonb) RETURNS jsonb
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
  on conflict("user") do update set annual_income=excluded.annual_income,annual_expenses=excluded.annual_expenses,retirement_age=excluded.retirement_age,current_age=excluded.current_age,expected_return=excluded.expected_return,inflation=excluded.inflation,withdrawal_rate=excluded.withdrawal_rate,include_super=excluded.include_super,updated_at=now(); result_id:=p_user;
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


--
-- Name: wealth_save_liability(text, jsonb, text); Type: FUNCTION; Schema: stash; Owner: -
--

CREATE FUNCTION stash.wealth_save_liability(p_user text, p_data jsonb, p_id text DEFAULT NULL::text) RETURNS text
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
declare result_id text; existing stash.liability; source text:=coalesce(p_data->>'balanceSource','manual'); begin
 perform pg_advisory_xact_lock(hashtextextended('wealth:'||p_user,0));
 if source not in ('manual','bank') then raise exception using errcode='P0001',message='Invalid balance source'; end if;
 if source='bank' and p_data->>'linkedAccountId' is null then raise exception using errcode='P0001',message='Choose a bank account for automatic balances'; end if;
 if p_data->>'linkedAccountId' is not null then
  if not exists(select 1 from stash.bank_account_dto where "user"=p_user and id=p_data->>'linkedAccountId' and data->>'currency'=p_data->>'currency') then raise exception using errcode='P0001',message='Linked account is unavailable or uses another currency'; end if;
  if exists(select 1 from stash.liability where "user"=p_user and deleted_at is null and linked_account=p_data->>'linkedAccountId' and id is distinct from p_id) then raise exception using errcode='P0001',message='This bank account is already linked to a liability'; end if;
 end if;
 if p_id is not null then
  select * into existing from stash.liability where id=p_id and "user"=p_user and deleted_at is null for update;
  if not found then raise exception using errcode='P0001',message='Record is unavailable'; end if;
  if exists(select 1 from stash.liability_payment where "user"=p_user and liability_id=p_id) and (
   p_data->>'currency'<>existing.currency or (p_data->>'currentBalance')::numeric<>coalesce(existing.current_balance,existing.start_balance::numeric) or (p_data->>'startBalance')::numeric<>coalesce(existing.wealth_start_balance,existing.start_balance::numeric)) then
   raise exception using errcode='P0001',message='Balances and currency cannot change after payments; record a payment instead';
  end if;
  if p_data->>'currency'<>existing.currency and (exists(select 1 from stash.property where "user"=p_user and p_id=any(array[loan1_linked_liability,loan2_linked_liability,loan3_linked_liability,loan4_linked_liability])) or exists(select 1 from stash.vehicle where "user"=p_user and loan_linked_liability=p_id) or exists(select 1 from stash.other_asset where "user"=p_user and linked_liability=p_id)) then
   raise exception using errcode='P0001',message='Currency cannot change while linked to an asset';
  end if;
  update stash.liability set name=p_data->>'name',wealth_type=p_data->>'type',currency=p_data->>'currency',wealth_start_balance=(p_data->>'startBalance')::numeric,current_balance=(p_data->>'currentBalance')::numeric,wealth_interest_rate=(p_data->>'interestRate')::numeric,wealth_minimum_payment=(p_data->>'minimumPayment')::numeric,balance_source=source,wealth_frequency=p_data->>'frequency',linked_account=p_data->>'linkedAccountId',modified_at=now() where id=p_id and "user"=p_user returning id into result_id;
 else
  insert into stash.liability("user",name,type,start_balance,wealth_type,currency,wealth_start_balance,current_balance,wealth_interest_rate,wealth_minimum_payment,wealth_frequency,linked_account,balance_source)
  values(p_user,p_data->>'name',(case p_data->>'type' when 'vehicle' then 'car' when 'credit' then 'credit_card' when 'mortgage' then 'loan' when 'personal' then 'loan' else 'other' end)::stash.liability_type,(p_data->>'startBalance')::real,p_data->>'type',p_data->>'currency',(p_data->>'startBalance')::numeric,(p_data->>'currentBalance')::numeric,(p_data->>'interestRate')::numeric,(p_data->>'minimumPayment')::numeric,p_data->>'frequency',p_data->>'linkedAccountId',source) returning id into result_id;
 end if;
 return result_id;
end $$;


--
-- Name: wealth_state(text, integer, integer); Type: FUNCTION; Schema: stash; Owner: -
--

CREATE FUNCTION stash.wealth_state(p_user text, p_page integer DEFAULT 1, p_limit integer DEFAULT 100) RETURNS jsonb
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
 select jsonb_build_object('annualIncome',annual_income,'annualExpenses',annual_expenses,'retirementAge',retirement_age,'currentAge',current_age,'expectedReturn',expected_return,'inflation',inflation,'withdrawalRate',withdrawal_rate,'includeSuper',include_super) into planning from stash.wealth_planning where "user"=p_user;
 return result||jsonb_build_object('planning',coalesce(planning,'{"annualIncome":0,"annualExpenses":0,"retirementAge":60,"currentAge":30,"expectedReturn":7,"inflation":2.5,"withdrawalRate":4,"includeSuper":false}'::jsonb),'reportingCurrency','AUD','summary',stash.wealth_summary(p_user),'pagination',pagination);
end $_$;


--
-- Name: wealth_summary(text); Type: FUNCTION; Schema: stash; Owner: -
--

CREATE FUNCTION stash.wealth_summary(p_user text) RETURNS jsonb
    LANGUAGE sql STABLE
    SET search_path TO ''
    AS $$
 with asset_rows as (select data from stash.asset_dto where "user"=p_user),
 liability_rows as (select data from stash.liability_dto where "user"=p_user),
 accounts as (select data from stash.bank_account_dto a where "user"=p_user and not exists(select 1 from stash.liability l where l."user"=p_user and l.deleted_at is null and l.linked_account=a.id)),
 bank as(select coalesce(sum(greatest((data->>'balance')::numeric,0)) filter(where data->>'currency'='AUD'),0) assets,coalesce(sum(greatest(-(data->>'balance')::numeric,0)) filter(where data->>'currency'='AUD'),0) debts,count(*) filter(where data->>'balance' is null) missing from accounts),
 totals as(select
  coalesce((select sum((data->>'currentValue')::numeric) from asset_rows where data->>'currency'='AUD'),0)+(select assets from bank)+coalesce((select sum((data->>'bankCredit')::numeric) from liability_rows where data->>'currency'='AUD'),0)+coalesce((select sum(units*current_price) from stash.holding where "user"=p_user and currency='AUD'),0) assets,
  coalesce((select sum((data->>'effectiveBalance')::numeric) from liability_rows where data->>'currency'='AUD'),0)+(select debts from bank) liabilities,
  coalesce((select sum(balance) from stash.super_account where "user"=p_user and currency='AUD'),0) super,
  coalesce((select sum((data->>'currentValue')::numeric) from asset_rows where data->>'currency'='AUD' and data->>'kind'<>'vehicle' and not (data->>'isPrimaryResidence')::boolean),0)+(select assets from bank)+coalesce((select sum((data->>'bankCredit')::numeric) from liability_rows where data->>'currency'='AUD'),0)+coalesce((select sum(units*current_price) from stash.holding where "user"=p_user and currency='AUD'),0) investable),
 excluded as(select coalesce(jsonb_agg(distinct currency order by currency),'[]') currencies from (
  select data->>'currency' currency from asset_rows union all select data->>'currency' from liability_rows union all select data->>'currency' from accounts union all select currency from stash.holding where "user"=p_user union all select currency from stash.super_account where "user"=p_user) c where currency<>'AUD'),
 flags as(select exists(select 1 from liability_rows where data->>'effectiveBalance' is null or (data->>'balanceSource'='bank' and (data->>'bankFreshness' in ('stale','unavailable') or data->>'bankObservedAt' is null or (data->>'bankObservedAt')::timestamptz<now()-interval '48 hours'))) or (select missing>0 from bank) or exists(select 1 from asset_rows where data->>'valuationDate' is null or (data->>'valuationDate')::date<current_date-90) or exists(select 1 from accounts where data->>'freshness' in ('stale','unavailable') or data->>'observedAt' is null or (data->>'observedAt')::timestamptz<now()-interval '48 hours') or exists(select 1 from stash.holding where "user"=p_user and units>0 and (price_date is null or price_date<current_date-7)) or exists(select 1 from stash.super_account where "user"=p_user and balance_date<current_date-90) incomplete)
 select jsonb_build_object('assets',assets,'liabilities',liabilities,'super',super,'netWorth',assets+super-liabilities,'investable',investable,'excludedCurrencies',currencies,'incomplete',incomplete,'missingBalances',(select missing from bank)+(select count(*) from liability_rows where data->>'effectiveBalance' is null)) from totals cross join excluded cross join flags;
$$;


--
-- Name: wealth_validate_links(); Type: FUNCTION; Schema: stash; Owner: -
--

CREATE FUNCTION stash.wealth_validate_links() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
declare links text[]; linked text; asset_exists boolean; begin
 if tg_table_name='property' then
  links:=array[new.loan1_linked_liability,new.loan2_linked_liability,new.loan3_linked_liability,new.loan4_linked_liability];
 elsif tg_table_name='vehicle' then links:=array[new.loan_linked_liability];
 elsif tg_table_name='other_asset' then links:=array[new.linked_liability];
 elsif tg_table_name='liability' then
  if new.linked_account is not null and not exists(select 1 from stash.redbark_account a join stash.user_redbark u on u.id=a.user_redbark_id and u."user"=new."user" where a.id=new.linked_account and a."user"=new."user" and a.deleted_at is null) then
   raise exception using errcode='P0001',message='Linked record is unavailable';
  end if;
  return new;
 elsif tg_table_name='asset_valuation' then
  if new.kind='property' then select exists(select 1 from stash.property where id=new.asset_id and "user"=new."user" and deleted_at is null) into asset_exists;
  elsif new.kind='vehicle' then select exists(select 1 from stash.vehicle where id=new.asset_id and "user"=new."user" and deleted_at is null) into asset_exists;
  else select exists(select 1 from stash.other_asset where id=new.asset_id and "user"=new."user" and deleted_at is null) into asset_exists; end if;
  if not asset_exists then raise exception using errcode='P0001',message='Linked record is unavailable'; end if;
  return new;
 end if;
 foreach linked in array links loop
  if linked is not null and not exists(select 1 from stash.liability where id=linked and "user"=new."user" and deleted_at is null and currency=new.currency) then
   raise exception using errcode='P0001',message='Linked record is unavailable or uses another currency';
  end if;
 end loop;
 return new;
end $$;


--
-- Name: account; Type: TABLE; Schema: stash; Owner: -
--

CREATE TABLE stash.account (
    "userId" text NOT NULL,
    type text NOT NULL,
    provider text NOT NULL,
    "providerAccountId" text NOT NULL,
    refresh_token text,
    access_token text,
    expires_at integer,
    token_type text,
    scope text,
    id_token text,
    session_state text,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "updatedAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: application_audit; Type: TABLE; Schema: stash; Owner: -
--

CREATE TABLE stash.application_audit (
    id text DEFAULT stash.generate_ulid(NULL::text) NOT NULL,
    actor text,
    action text NOT NULL,
    target text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT application_audit_id_ulid CHECK ((id ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'::text))
);


--
-- Name: application_settings; Type: TABLE; Schema: stash; Owner: -
--

CREATE TABLE stash.application_settings (
    id boolean DEFAULT true NOT NULL,
    version integer DEFAULT 0 NOT NULL,
    config jsonb DEFAULT '{}'::jsonb NOT NULL,
    secrets jsonb DEFAULT '{}'::jsonb NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT application_settings_config_check CHECK ((jsonb_typeof(config) = 'object'::text)),
    CONSTRAINT application_settings_id_check CHECK (id),
    CONSTRAINT application_settings_secrets_check CHECK ((jsonb_typeof(secrets) = 'object'::text))
);


--
-- Name: other_asset; Type: TABLE; Schema: stash; Owner: -
--

CREATE TABLE stash.other_asset (
    id text DEFAULT stash.generate_ulid(NULL::text) NOT NULL,
    "user" text NOT NULL,
    name text NOT NULL,
    currency stash.wealth_currency DEFAULT 'AUD'::text NOT NULL,
    purchase_value stash.wealth_money NOT NULL,
    current_value stash.wealth_money NOT NULL,
    valuation_date date,
    linked_liability text,
    deleted_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    asset_type text DEFAULT 'other'::text NOT NULL,
    quantity_grams numeric(18,6),
    metal_price_id uuid,
    CONSTRAINT other_asset_asset_type_check CHECK ((asset_type = ANY (ARRAY['gold'::text, 'silver'::text, 'platinum'::text, 'other'::text]))),
    CONSTRAINT other_asset_id_ulid CHECK ((id ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'::text)),
    CONSTRAINT other_asset_metal_quantity CHECK ((((asset_type = 'other'::text) AND (quantity_grams IS NULL) AND (metal_price_id IS NULL)) OR ((asset_type <> 'other'::text) AND (quantity_grams IS NOT NULL) AND (quantity_grams > (0)::numeric) AND (quantity_grams <= (1000000)::numeric)))),
    CONSTRAINT other_asset_name_check CHECK (((length(name) >= 1) AND (length(name) <= 160)))
);


--
-- Name: property; Type: TABLE; Schema: stash; Owner: -
--

CREATE TABLE stash.property (
    id text DEFAULT stash.generate_ulid(NULL::text) NOT NULL,
    "user" text NOT NULL,
    name text,
    loan1_linked_liability text,
    loan2_linked_liability text,
    loan3_linked_liability text,
    loan4_linked_liability text,
    purchase_value real NOT NULL,
    current_value real NOT NULL,
    move_in_date date,
    move_out_date date,
    is_primary_residence boolean DEFAULT true NOT NULL,
    address_line_1 text,
    address_line_2 text,
    address_city text,
    address_state text,
    address_postcode text,
    au_realestate_property_id text,
    is_manage_value boolean DEFAULT true,
    modified_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    wealth_purchase_value numeric(18,2),
    wealth_current_value numeric(18,2),
    currency text DEFAULT 'AUD'::text NOT NULL,
    valuation_date date,
    cover_photo_path text,
    CONSTRAINT property_cover_photo_path_format CHECK (((cover_photo_path IS NULL) OR (cover_photo_path ~ '^[0-9a-f]{64}/[0-9a-f-]{36}\.webp$'::text))),
    CONSTRAINT property_id_ulid CHECK ((id ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'::text)),
    CONSTRAINT property_wealth_values CHECK ((((wealth_purchase_value IS NULL) OR ((wealth_purchase_value >= (0)::numeric) AND (wealth_purchase_value < 'Infinity'::numeric))) AND ((wealth_current_value IS NULL) OR ((wealth_current_value >= (0)::numeric) AND (wealth_current_value < 'Infinity'::numeric))) AND (currency ~ '^[A-Z]{3}$'::text)))
);


--
-- Name: vehicle; Type: TABLE; Schema: stash; Owner: -
--

CREATE TABLE stash.vehicle (
    id text DEFAULT stash.generate_ulid(NULL::text) NOT NULL,
    "user" text NOT NULL,
    name text,
    loan_linked_liability text,
    purchase_value real NOT NULL,
    current_value real NOT NULL,
    added_value_accessories real,
    build_year bigint,
    model_year bigint,
    make text,
    model text,
    colour text,
    vin text,
    registration_number text,
    registration_state text,
    registration_linked_budget text,
    insurance_linked_budget text,
    servicing_linked_budget text,
    average_annual_kms bigint DEFAULT '10000'::bigint,
    garaging_state text,
    condition smallint,
    is_manage_value boolean DEFAULT true,
    modified_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    wealth_purchase_value numeric(18,2),
    wealth_current_value numeric(18,2),
    currency text DEFAULT 'AUD'::text NOT NULL,
    valuation_date date,
    image text,
    CONSTRAINT vehicle_id_ulid CHECK ((id ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'::text)),
    CONSTRAINT vehicle_wealth_values CHECK ((((wealth_purchase_value IS NULL) OR ((wealth_purchase_value >= (0)::numeric) AND (wealth_purchase_value < 'Infinity'::numeric))) AND ((wealth_current_value IS NULL) OR ((wealth_current_value >= (0)::numeric) AND (wealth_current_value < 'Infinity'::numeric))) AND (currency ~ '^[A-Z]{3}$'::text)))
);


--
-- Name: asset_dto; Type: VIEW; Schema: stash; Owner: -
--

CREATE VIEW stash.asset_dto WITH (security_invoker='true') AS
 SELECT property."user",
    property.id,
    jsonb_build_object('id', property.id, 'kind', 'property', 'name', COALESCE(property.name, 'Property'::text), 'currency', property.currency, 'purchaseValue', COALESCE(property.wealth_purchase_value, (property.purchase_value)::numeric), 'currentValue', COALESCE(property.wealth_current_value, (property.current_value)::numeric), 'valuationDate', property.valuation_date, 'liabilityIds', array_remove(ARRAY[property.loan1_linked_liability, property.loan2_linked_liability, property.loan3_linked_liability, property.loan4_linked_liability], NULL::text), 'isPrimaryResidence', property.is_primary_residence) AS data
   FROM stash.property
  WHERE (property.deleted_at IS NULL)
UNION ALL
 SELECT vehicle."user",
    vehicle.id,
    jsonb_build_object('id', vehicle.id, 'kind', 'vehicle', 'name', COALESCE(vehicle.name, 'Vehicle'::text), 'currency', vehicle.currency, 'purchaseValue', COALESCE(vehicle.wealth_purchase_value, (vehicle.purchase_value)::numeric), 'currentValue', COALESCE(vehicle.wealth_current_value, (vehicle.current_value)::numeric), 'valuationDate', vehicle.valuation_date, 'liabilityIds', array_remove(ARRAY[vehicle.loan_linked_liability], NULL::text), 'isPrimaryResidence', false) AS data
   FROM stash.vehicle
  WHERE (vehicle.deleted_at IS NULL)
UNION ALL
 SELECT other_asset."user",
    other_asset.id,
    jsonb_build_object('id', other_asset.id, 'kind', 'other', 'name', other_asset.name, 'currency', other_asset.currency, 'purchaseValue', other_asset.purchase_value, 'currentValue', other_asset.current_value, 'valuationDate', other_asset.valuation_date, 'liabilityIds', array_remove(ARRAY[other_asset.linked_liability], NULL::text), 'isPrimaryResidence', false) AS data
   FROM stash.other_asset
  WHERE (other_asset.deleted_at IS NULL);


--
-- Name: asset_valuation; Type: TABLE; Schema: stash; Owner: -
--

CREATE TABLE stash.asset_valuation (
    id text DEFAULT stash.generate_ulid(NULL::text) NOT NULL,
    "user" text NOT NULL,
    asset_id text NOT NULL,
    kind text NOT NULL,
    value stash.wealth_money NOT NULL,
    date date NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    metal_price_id uuid,
    quantity_grams numeric(18,6),
    CONSTRAINT asset_valuation_id_ulid CHECK ((id ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'::text)),
    CONSTRAINT asset_valuation_kind_check CHECK ((kind = ANY (ARRAY['property'::text, 'vehicle'::text, 'other'::text]))),
    CONSTRAINT asset_valuation_metal_provenance CHECK ((((metal_price_id IS NULL) AND (quantity_grams IS NULL)) OR ((metal_price_id IS NOT NULL) AND (quantity_grams IS NOT NULL) AND (quantity_grams > (0)::numeric) AND (quantity_grams <= (1000000)::numeric) AND (kind = 'other'::text))))
);


--
-- Name: asset_valuation_dto; Type: VIEW; Schema: stash; Owner: -
--

CREATE VIEW stash.asset_valuation_dto WITH (security_invoker='true') AS
 WITH assets AS (
         SELECT property."user",
            property.id,
            'property'::text AS kind,
            COALESCE(property.name, 'Property'::text) AS name,
            property.currency
           FROM stash.property
        UNION ALL
         SELECT vehicle."user",
            vehicle.id,
            'vehicle'::text AS text,
            COALESCE(vehicle.name, 'Vehicle'::text) AS "coalesce",
            vehicle.currency
           FROM stash.vehicle
        UNION ALL
         SELECT other_asset."user",
            other_asset.id,
            'other'::text AS text,
            other_asset.name,
            other_asset.currency
           FROM stash.other_asset
        )
 SELECT v."user",
    v.id,
    jsonb_build_object('id', v.id, 'assetId', v.asset_id, 'assetName', a.name, 'currency', a.currency, 'kind', v.kind, 'value', v.value, 'date', v.date) AS data
   FROM (stash.asset_valuation v
     JOIN assets a ON (((a.id = v.asset_id) AND (a.kind = v.kind) AND (a."user" = v."user"))));


--
-- Name: authenticator; Type: TABLE; Schema: stash; Owner: -
--

CREATE TABLE stash.authenticator (
    "credentialID" text NOT NULL,
    "userId" text NOT NULL,
    "providerAccountId" text NOT NULL,
    "credentialPublicKey" text NOT NULL,
    counter integer NOT NULL,
    "credentialDeviceType" text NOT NULL,
    "credentialBackedUp" boolean NOT NULL,
    transports text
);


--
-- Name: redbark_account; Type: TABLE; Schema: stash; Owner: -
--

CREATE TABLE stash.redbark_account (
    remote_id text NOT NULL,
    "user" text NOT NULL,
    remote_connection_id text,
    provider text,
    category text,
    name text,
    type text,
    account_number text,
    currency text,
    status text,
    institution_id text,
    institution_name text,
    institution_logo text,
    is_livemode boolean,
    last_updated_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    user_redbark_id text NOT NULL,
    payload jsonb,
    observed_at timestamp with time zone,
    changed_at timestamp with time zone,
    deleted_at timestamp with time zone,
    nickname text,
    id text DEFAULT stash.generate_ulid(NULL::text) NOT NULL,
    CONSTRAINT redbark_account_id_ulid CHECK ((id ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'::text)),
    CONSTRAINT redbark_account_nickname_check CHECK (((nickname IS NULL) OR ((nickname = btrim(nickname, '	

                  　﻿'::text)) AND (((length(nickname) + length(regexp_replace(nickname, '[^𐀀-􏿿]'::text, ''::text, 'g'::text))) >= 1) AND ((length(nickname) + length(regexp_replace(nickname, '[^𐀀-􏿿]'::text, ''::text, 'g'::text))) <= 80)))))
);


--
-- Name: redbark_balance; Type: TABLE; Schema: stash; Owner: -
--

CREATE TABLE stash.redbark_balance (
    user_redbark_id text NOT NULL,
    account_id text NOT NULL,
    payload jsonb NOT NULL,
    current_amount numeric GENERATED ALWAYS AS (((payload #>> '{current,amount}'::text[]))::numeric) STORED,
    available_amount numeric GENERATED ALWAYS AS (((payload #>> '{available,amount}'::text[]))::numeric) STORED,
    currency text GENERATED ALWAYS AS ((payload ->> 'currency'::text)) STORED,
    freshness text GENERATED ALWAYS AS ((payload ->> 'freshness'::text)) STORED,
    observed_at timestamp with time zone NOT NULL,
    changed_at timestamp with time zone NOT NULL,
    deleted_at timestamp with time zone,
    id text DEFAULT stash.generate_ulid(NULL::text) NOT NULL,
    CONSTRAINT redbark_balance_id_ulid CHECK ((id ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'::text)),
    CONSTRAINT redbark_balance_payload_check CHECK ((jsonb_typeof(payload) = 'object'::text))
);


--
-- Name: user_redbark; Type: TABLE; Schema: stash; Owner: -
--

CREATE TABLE stash.user_redbark (
    id text DEFAULT stash.generate_ulid(NULL::text) NOT NULL,
    "user" text NOT NULL,
    remote_id text NOT NULL,
    plan text,
    status text,
    entitlements jsonb,
    limits jsonb,
    billing jsonb,
    timezone text,
    api_version text,
    modified_at timestamp with time zone,
    last_synced_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    payload jsonb,
    observed_at timestamp with time zone,
    CONSTRAINT user_redbark_id_ulid CHECK ((id ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'::text))
);


--
-- Name: bank_account_dto; Type: VIEW; Schema: stash; Owner: -
--

CREATE VIEW stash.bank_account_dto WITH (security_invoker='true') AS
 SELECT a."user",
    a.id,
    jsonb_build_object('id', a.id, 'name', COALESCE(a.nickname, a.name, 'Bank account'::text), 'nickname', a.nickname, 'bankName', COALESCE(a.name, 'Bank account'::text), 'type', COALESCE(a.type, 'unknown'::text), 'currency', upper(COALESCE(b.currency, a.currency, 'UNKNOWN'::text)), 'balance', stash.wealth_bank_major(b.current_amount, COALESCE(b.currency, a.currency)), 'institution', a.institution_name, 'freshness', b.freshness, 'observedAt', b.observed_at) AS data
   FROM ((stash.redbark_account a
     JOIN stash.user_redbark u ON (((u.id = a.user_redbark_id) AND (u."user" = a."user"))))
     LEFT JOIN stash.redbark_balance b ON (((b.user_redbark_id = u.id) AND (b.account_id = a.id) AND (b.deleted_at IS NULL))))
  WHERE (a.deleted_at IS NULL);


--
-- Name: budget; Type: TABLE; Schema: stash; Owner: -
--

CREATE TABLE stash.budget (
    id text DEFAULT stash.generate_ulid(NULL::text) NOT NULL,
    "user" text NOT NULL,
    name text NOT NULL,
    direction text NOT NULL,
    amount stash.wealth_money NOT NULL,
    currency stash.wealth_currency DEFAULT 'AUD'::text NOT NULL,
    frequency stash.wealth_frequency NOT NULL,
    next_due date NOT NULL,
    deleted_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT budget_direction_check CHECK ((direction = ANY (ARRAY['income'::text, 'expense'::text]))),
    CONSTRAINT budget_id_ulid CHECK ((id ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'::text)),
    CONSTRAINT budget_name_check CHECK (((length(name) >= 1) AND (length(name) <= 160)))
);


--
-- Name: budget_allocation; Type: TABLE; Schema: stash; Owner: -
--

CREATE TABLE stash.budget_allocation (
    id text DEFAULT stash.generate_ulid(NULL::text) NOT NULL,
    "user" text NOT NULL,
    name text NOT NULL,
    preset text NOT NULL,
    mode text NOT NULL,
    amount numeric(14,2) NOT NULL,
    account_id text,
    goal_id text,
    enabled boolean DEFAULT true NOT NULL,
    deleted_at timestamp with time zone,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT budget_allocation_amount_check CHECK (((amount >= (0)::numeric) AND (amount <= (1000000000)::numeric))),
    CONSTRAINT budget_allocation_check CHECK (((mode <> 'percent'::text) OR (amount <= (100)::numeric))),
    CONSTRAINT budget_allocation_check1 CHECK (((mode <> 'remainder'::text) OR (amount = (0)::numeric))),
    CONSTRAINT budget_allocation_id_ulid CHECK ((id ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'::text)),
    CONSTRAINT budget_allocation_mode_check CHECK ((mode = ANY (ARRAY['fixed'::text, 'percent'::text, 'remainder'::text]))),
    CONSTRAINT budget_allocation_name_check CHECK (((length(name) >= 1) AND (length(name) <= 160))),
    CONSTRAINT budget_allocation_preset_check CHECK ((preset = ANY (ARRAY['cash_savings'::text, 'emergency_fund'::text, 'holiday'::text, 'investments'::text, 'custom'::text])))
);


--
-- Name: budget_assignment; Type: TABLE; Schema: stash; Owner: -
--

CREATE TABLE stash.budget_assignment (
    "user" text NOT NULL,
    source_key text NOT NULL,
    category text NOT NULL,
    merchant text DEFAULT ''::text NOT NULL,
    account_id text,
    funding_source_key text,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    priority text DEFAULT 'flexible'::text NOT NULL,
    id text DEFAULT stash.generate_ulid(NULL::text) NOT NULL,
    extra_monthly_payment numeric(14,2) DEFAULT 0 NOT NULL,
    payee_id text,
    description text DEFAULT ''::text NOT NULL,
    tags text[] DEFAULT '{}'::text[] NOT NULL,
    show_in_bills_calendar boolean DEFAULT true NOT NULL,
    notify_upcoming_payments boolean DEFAULT false NOT NULL,
    CONSTRAINT budget_assignment_category_check CHECK (((length(category) >= 1) AND (length(category) <= 100))),
    CONSTRAINT budget_assignment_description_check CHECK ((length(description) <= 2000)),
    CONSTRAINT budget_assignment_extra_payment_check CHECK (((extra_monthly_payment >= (0)::numeric) AND (extra_monthly_payment <= (1000000000)::numeric) AND ((extra_monthly_payment = (0)::numeric) OR (source_key ~~ 'liability:%'::text)))),
    CONSTRAINT budget_assignment_funding_source_key_check CHECK ((funding_source_key ~ '^(employment|rental|budget):.+$'::text)),
    CONSTRAINT budget_assignment_id_ulid CHECK ((id ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'::text)),
    CONSTRAINT budget_assignment_merchant_check CHECK ((length(merchant) <= 160)),
    CONSTRAINT budget_assignment_priority_check CHECK ((priority = ANY (ARRAY['essential'::text, 'important'::text, 'flexible'::text, 'optional'::text]))),
    CONSTRAINT budget_assignment_source_key_check CHECK ((source_key ~ '^(employment|rental|liability|budget):.+$'::text)),
    CONSTRAINT budget_assignment_tags_check CHECK ((cardinality(tags) <= 20)),
    CONSTRAINT budget_assignment_tags_valid CHECK (stash.stash_budget_tags_valid(tags))
);


--
-- Name: budget_dto; Type: VIEW; Schema: stash; Owner: -
--

CREATE VIEW stash.budget_dto WITH (security_invoker='true') AS
 SELECT "user",
    id,
    jsonb_build_object('id', id, 'name', name, 'direction', direction, 'amount', amount, 'currency', currency, 'frequency', frequency, 'nextDue', next_due) AS data
   FROM stash.budget
  WHERE (deleted_at IS NULL);


--
-- Name: budget_editor_state; Type: TABLE; Schema: stash; Owner: -
--

CREATE TABLE stash.budget_editor_state (
    "user" text NOT NULL,
    revision text DEFAULT 'initial'::text NOT NULL,
    category_order text[] DEFAULT '{}'::text[] NOT NULL,
    item_order text[] DEFAULT '{}'::text[] NOT NULL,
    visible_columns text[] DEFAULT '{merchant,amount,cadence,percent,account,priority,status}'::text[] NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    show_category_totals boolean DEFAULT false NOT NULL,
    show_cents boolean DEFAULT true NOT NULL,
    payday_source text DEFAULT 'all:fortnight'::text NOT NULL,
    CONSTRAINT budget_editor_payday_source_check CHECK (((length(payday_source) <= 160) AND (payday_source ~ '^(all:(fortnight|month)|(employment|rental|budget):[a-zA-Z0-9_-]+)$'::text))),
    CONSTRAINT budget_editor_state_order_limits_check CHECK (((cardinality(category_order) <= 11000) AND (cardinality(item_order) <= 1000))),
    CONSTRAINT budget_editor_state_visible_columns_check CHECK ((visible_columns <@ ARRAY['merchant'::text, 'amount'::text, 'cadence'::text, 'percent'::text, 'monthly'::text, 'weekly'::text, 'yearly'::text, 'account'::text, 'priority'::text, 'status'::text]))
);


--
-- Name: budget_matching_rule; Type: TABLE; Schema: stash; Owner: -
--

CREATE TABLE stash.budget_matching_rule (
    id text DEFAULT stash.generate_ulid(NULL::text) NOT NULL,
    "user" text NOT NULL,
    source_key text NOT NULL,
    name text NOT NULL,
    enabled boolean DEFAULT true NOT NULL,
    currency text NOT NULL,
    conditions jsonb NOT NULL,
    seed_transactions jsonb DEFAULT '[]'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT budget_matching_rule_conditions_check CHECK ((jsonb_typeof(conditions) = 'object'::text)),
    CONSTRAINT budget_matching_rule_currency_check CHECK ((currency ~ '^[A-Z]{3}$'::text)),
    CONSTRAINT budget_matching_rule_id_ulid CHECK ((id ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'::text)),
    CONSTRAINT budget_matching_rule_name_check CHECK (((length(name) >= 1) AND (length(name) <= 160))),
    CONSTRAINT budget_matching_rule_seed_transactions_check CHECK (((jsonb_typeof(seed_transactions) = 'array'::text) AND (jsonb_array_length(seed_transactions) <= 50))),
    CONSTRAINT budget_matching_rule_source_key_check CHECK ((source_key ~ '^(budget|liability):[a-zA-Z0-9_-]+$'::text))
);


--
-- Name: dividend; Type: TABLE; Schema: stash; Owner: -
--

CREATE TABLE stash.dividend (
    id text DEFAULT stash.generate_ulid(NULL::text) NOT NULL,
    "user" text NOT NULL,
    holding_id text NOT NULL,
    amount stash.wealth_money NOT NULL,
    franking stash.wealth_money NOT NULL,
    withheld stash.wealth_money NOT NULL,
    date date NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT dividend_check CHECK (((withheld)::numeric <= (amount)::numeric)),
    CONSTRAINT dividend_id_ulid CHECK ((id ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'::text))
);


--
-- Name: holding; Type: TABLE; Schema: stash; Owner: -
--

CREATE TABLE stash.holding (
    id text DEFAULT stash.generate_ulid(NULL::text) NOT NULL,
    "user" text NOT NULL,
    symbol text NOT NULL,
    name text NOT NULL,
    type text NOT NULL,
    currency stash.wealth_currency DEFAULT 'AUD'::text NOT NULL,
    units stash.wealth_precision DEFAULT 0 NOT NULL,
    current_price stash.wealth_precision NOT NULL,
    price_date date,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT holding_id_ulid CHECK ((id ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'::text)),
    CONSTRAINT holding_name_check CHECK (((length(name) >= 1) AND (length(name) <= 160))),
    CONSTRAINT holding_symbol_check CHECK (((length(symbol) >= 1) AND (length(symbol) <= 32))),
    CONSTRAINT holding_type_check CHECK ((type = ANY (ARRAY['share'::text, 'etf'::text, 'crypto'::text, 'managed-fund'::text, 'other'::text])))
);


--
-- Name: dividend_dto; Type: VIEW; Schema: stash; Owner: -
--

CREATE VIEW stash.dividend_dto WITH (security_invoker='true') AS
 SELECT d."user",
    d.id,
    jsonb_build_object('id', d.id, 'holdingId', d.holding_id, 'holdingName', h.name, 'currency', h.currency, 'amount', d.amount, 'franking', d.franking, 'withheld', d.withheld, 'date', d.date) AS data
   FROM (stash.dividend d
     JOIN stash.holding h ON (((h.id = d.holding_id) AND (h."user" = d."user"))));


--
-- Name: employer; Type: TABLE; Schema: stash; Owner: -
--

CREATE TABLE stash.employer (
    id text DEFAULT stash.generate_ulid(NULL::text) NOT NULL,
    legal_name text,
    au_abn text,
    domain text,
    modified_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    "user" text,
    CONSTRAINT employer_id_ulid CHECK ((id ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'::text))
);


--
-- Name: employment; Type: TABLE; Schema: stash; Owner: -
--

CREATE TABLE stash.employment (
    id text DEFAULT stash.generate_ulid(NULL::text) NOT NULL,
    "user" text NOT NULL,
    type stash.employment_type NOT NULL,
    status stash.employment_status NOT NULL,
    start_date date NOT NULL,
    resign_date date,
    end_date date,
    employer text,
    annual_salary numeric(18,2),
    pay_day_of_month smallint,
    pay_day_of_week smallint,
    pay_frequency stash.salary_frequency NOT NULL,
    net_pay numeric(18,2),
    pay_currency text DEFAULT 'AUD'::text NOT NULL,
    modified_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    annual_bonus_amount numeric(18,2),
    annual_bonus_pay_frequency stash.money_frequency,
    annual_bonus_percent real,
    au_tax_no_taxfree_threshold boolean DEFAULT false NOT NULL,
    au_super_percent real DEFAULT '12'::real,
    linked_pay_account text,
    pay_day_of_month_2 smallint,
    next_pay_date date,
    pro_rata_casual_hours numeric(6,1),
    pro_rata_casual_unit text,
    pro_rata_casual_period text,
    au_salary_sacrifice_amount numeric(16,2),
    au_salary_sacrifice_frequency stash.salary_frequency,
    au_voluntary_super_amount numeric(16,2),
    CONSTRAINT employment_id_ulid CHECK ((id ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'::text)),
    CONSTRAINT employment_income_amounts CHECK ((((annual_salary IS NULL) OR ((annual_salary >= (0)::numeric) AND (annual_salary < 'Infinity'::numeric))) AND ((net_pay IS NULL) OR ((net_pay >= (0)::numeric) AND (net_pay < 'Infinity'::numeric))) AND ((annual_bonus_amount IS NULL) OR ((annual_bonus_amount >= (0)::numeric) AND (annual_bonus_amount < 'Infinity'::numeric))))),
    CONSTRAINT employment_income_dates CHECK ((((end_date IS NULL) OR (end_date >= start_date)) AND ((resign_date IS NULL) OR (resign_date >= start_date)))),
    CONSTRAINT employment_income_days CHECK ((((pay_day_of_week IS NULL) OR ((pay_day_of_week >= 0) AND (pay_day_of_week <= 6))) AND ((pay_day_of_month IS NULL) OR ((pay_day_of_month >= 1) AND (pay_day_of_month <= 31))) AND ((pay_day_of_month_2 IS NULL) OR ((pay_frequency = 'x2m'::stash.salary_frequency) AND (pay_day_of_month IS NOT NULL) AND ((pay_day_of_month_2 >= 1) AND (pay_day_of_month_2 <= 31)) AND (pay_day_of_month_2 <> pay_day_of_month))))),
    CONSTRAINT employment_income_rates CHECK ((((annual_bonus_percent IS NULL) OR ((annual_bonus_percent >= (0)::double precision) AND (annual_bonus_percent <= (100)::double precision))) AND ((au_super_percent IS NULL) OR ((au_super_percent >= (0)::double precision) AND (au_super_percent <= (100)::double precision))))),
    CONSTRAINT employment_pro_rata_plan CHECK ((((pro_rata_casual_hours IS NULL) AND (pro_rata_casual_unit IS NULL) AND (pro_rata_casual_period IS NULL)) OR ((pro_rata_casual_hours IS NOT NULL) AND (pro_rata_casual_unit IS NOT NULL) AND (pro_rata_casual_period IS NOT NULL) AND ((pro_rata_casual_hours >= (0)::numeric) AND (pro_rata_casual_hours <= (558)::numeric)) AND (pro_rata_casual_unit = ANY (ARRAY['hour'::text, 'day'::text])) AND (pro_rata_casual_period = ANY (ARRAY['week'::text, 'fortnight'::text, 'month'::text]))))),
    CONSTRAINT employment_salary_sacrifice_plan CHECK ((((au_salary_sacrifice_amount IS NULL) AND (au_salary_sacrifice_frequency IS NULL)) OR ((au_salary_sacrifice_amount IS NOT NULL) AND (au_salary_sacrifice_frequency IS NOT NULL) AND (au_salary_sacrifice_amount > (0)::numeric) AND (au_salary_sacrifice_amount <= ('1000000000000'::bigint)::numeric)))),
    CONSTRAINT employment_voluntary_super_plan CHECK (((au_voluntary_super_amount IS NULL) OR ((au_voluntary_super_amount > (0)::numeric) AND (au_voluntary_super_amount <= ('1000000000000'::bigint)::numeric))))
);


--
-- Name: holding_dto; Type: VIEW; Schema: stash; Owner: -
--

CREATE VIEW stash.holding_dto WITH (security_invoker='true') AS
 SELECT "user",
    id,
    jsonb_build_object('id', id, 'symbol', symbol, 'name', name, 'type', type, 'currency', currency, 'units', units, 'currentPrice', current_price, 'priceDate', price_date) AS data
   FROM stash.holding;


--
-- Name: income_account_dto; Type: VIEW; Schema: stash; Owner: -
--

CREATE VIEW stash.income_account_dto WITH (security_invoker='true') AS
 SELECT a."user",
    a.id,
    a.deleted_at,
    jsonb_build_object('id', a.id, 'connectionId', a.user_redbark_id, 'name', COALESCE(a.nickname, a.name, 'Bank account'::text), 'currency', upper(COALESCE(a.currency, 'UNKNOWN'::text))) AS data
   FROM (stash.redbark_account a
     JOIN stash.user_redbark u ON (((u.id = a.user_redbark_id) AND (u."user" = a."user"))));


--
-- Name: income_assignment; Type: TABLE; Schema: stash; Owner: -
--

CREATE TABLE stash.income_assignment (
    "user" text NOT NULL,
    provider text NOT NULL,
    connection_id text NOT NULL,
    account_id text DEFAULT ''::text NOT NULL,
    transaction_id text NOT NULL,
    target_type text NOT NULL,
    target_id text,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    id text DEFAULT stash.generate_ulid(NULL::text) NOT NULL,
    CONSTRAINT income_assignment_check CHECK (((target_type = ANY (ARRAY['employment'::text, 'rental'::text])) = (target_id IS NOT NULL))),
    CONSTRAINT income_assignment_id_ulid CHECK ((id ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'::text)),
    CONSTRAINT income_assignment_provider_check CHECK ((provider = ANY (ARRAY['bank'::text, 'stripe'::text]))),
    CONSTRAINT income_assignment_target_type_check CHECK ((target_type = ANY (ARRAY['employment'::text, 'rental'::text, 'transfer'::text, 'ignore'::text])))
);


--
-- Name: income_employer_dto; Type: VIEW; Schema: stash; Owner: -
--

CREATE VIEW stash.income_employer_dto WITH (security_invoker='true') AS
 SELECT employer."user",
    employer.id,
    jsonb_build_object('id', employer.id, 'legalName', COALESCE(employer.legal_name, 'Employer'::text), 'abn', employer.au_abn, 'domain', employer.domain, 'shared', false) AS data
   FROM stash.employer
  WHERE ((employer."user" IS NOT NULL) AND (employer.deleted_at IS NULL))
UNION
 SELECT e."user",
    m.id,
    jsonb_build_object('id', m.id, 'legalName', COALESCE(m.legal_name, 'Employer'::text), 'abn', m.au_abn, 'domain', m.domain, 'shared', true) AS data
   FROM (stash.employer m
     JOIN stash.employment e ON ((e.employer = m.id)))
  WHERE ((m."user" IS NULL) AND (m.deleted_at IS NULL) AND (e.deleted_at IS NULL));


--
-- Name: income_employment_dto; Type: VIEW; Schema: stash; Owner: -
--

CREATE VIEW stash.income_employment_dto WITH (security_invoker='true') AS
 SELECT e."user",
    e.id,
    e.deleted_at,
    jsonb_build_object('id', e.id, 'employerId', e.employer, 'employerName', m.legal_name, 'employer',
        CASE
            WHEN (m.id IS NOT NULL) THEN jsonb_build_object('id', m.id, 'legalName', COALESCE(m.legal_name, 'Employer'::text), 'abn', m.au_abn, 'domain', m.domain, 'shared', (m."user" IS NULL))
            ELSE NULL::jsonb
        END, 'type', e.type, 'status', e.status, 'startDate', e.start_date, 'resignDate', e.resign_date, 'endDate', e.end_date, 'annualSalary', e.annual_salary, 'netPay', e.net_pay, 'currency', upper(e.pay_currency), 'payFrequency', e.pay_frequency, 'payDayOfWeek', e.pay_day_of_week, 'payDayOfMonth', e.pay_day_of_month, 'secondPayDayOfMonth', e.pay_day_of_month_2, 'annualBonusAmount', e.annual_bonus_amount, 'annualBonusPercent', e.annual_bonus_percent, 'bonusFrequency', e.annual_bonus_pay_frequency, 'superPercent', e.au_super_percent, 'claimTaxFreeThreshold', (NOT e.au_tax_no_taxfree_threshold), 'linkedAccountId', e.linked_pay_account) AS data
   FROM (stash.employment e
     LEFT JOIN stash.employer m ON (((m.id = e.employer) AND ((m."user" = e."user") OR (m."user" IS NULL)))));


--
-- Name: income_property_dto; Type: VIEW; Schema: stash; Owner: -
--

CREATE VIEW stash.income_property_dto WITH (security_invoker='true') AS
 SELECT "user",
    id,
    deleted_at,
    jsonb_build_object('id', id, 'name', COALESCE(name, 'Property'::text), 'currency', currency) AS data
   FROM stash.property;


--
-- Name: rental_income; Type: TABLE; Schema: stash; Owner: -
--

CREATE TABLE stash.rental_income (
    id text DEFAULT stash.generate_ulid(NULL::text) NOT NULL,
    "user" text NOT NULL,
    name text NOT NULL,
    property_id text NOT NULL,
    amount stash.wealth_money NOT NULL,
    currency stash.wealth_currency NOT NULL,
    frequency stash.wealth_frequency NOT NULL,
    start_date date NOT NULL,
    end_date date,
    next_due date NOT NULL,
    linked_account text,
    deleted_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    payment_provider text,
    payment_start_date date,
    CONSTRAINT rental_income_check CHECK (((end_date IS NULL) OR (end_date >= start_date))),
    CONSTRAINT rental_income_check1 CHECK (((next_due >= start_date) AND ((end_date IS NULL) OR (next_due <= end_date)))),
    CONSTRAINT rental_income_id_ulid CHECK ((id ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'::text)),
    CONSTRAINT rental_income_name_check CHECK (((length(name) >= 1) AND (length(name) <= 160))),
    CONSTRAINT rental_income_payment_provider_check CHECK ((payment_provider = ANY (ARRAY['bank'::text, 'stripe'::text]))),
    CONSTRAINT rental_income_payment_window_check CHECK (((payment_start_date IS NULL) OR (payment_start_date <= next_due)))
);


--
-- Name: income_rental_dto; Type: VIEW; Schema: stash; Owner: -
--

CREATE VIEW stash.income_rental_dto WITH (security_invoker='true') AS
 SELECT r."user",
    r.id,
    r.deleted_at,
    jsonb_build_object('id', r.id, 'name', r.name, 'propertyId', r.property_id, 'propertyName', COALESCE(p.name, 'Property'::text), 'amount', r.amount, 'currency', r.currency, 'frequency', r.frequency, 'startDate', r.start_date, 'endDate', r.end_date, 'nextDue', r.next_due, 'linkedAccountId', r.linked_account) AS data
   FROM (stash.rental_income r
     JOIN stash.property p ON (((p.id = r.property_id) AND (p."user" = r."user"))));


--
-- Name: income_request; Type: TABLE; Schema: stash; Owner: -
--

CREATE TABLE stash.income_request (
    "user" text NOT NULL,
    request_id uuid NOT NULL,
    command jsonb NOT NULL,
    result jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: income_rule; Type: TABLE; Schema: stash; Owner: -
--

CREATE TABLE stash.income_rule (
    id text DEFAULT stash.generate_ulid(NULL::text) NOT NULL,
    "user" text NOT NULL,
    name text NOT NULL,
    provider text NOT NULL,
    field text NOT NULL,
    metadata_key text,
    match text NOT NULL,
    pattern text NOT NULL,
    connection_id text,
    account_id text,
    target_type text NOT NULL,
    target_id text,
    enabled boolean DEFAULT true NOT NULL,
    deleted_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT income_rule_check CHECK (((field = 'metadata'::text) = (metadata_key IS NOT NULL))),
    CONSTRAINT income_rule_check1 CHECK (((provider <> 'bank'::text) OR (field = 'description'::text))),
    CONSTRAINT income_rule_check2 CHECK (((field <> 'customerId'::text) OR (match = 'exact'::text))),
    CONSTRAINT income_rule_check3 CHECK (((target_type = ANY (ARRAY['employment'::text, 'rental'::text])) = (target_id IS NOT NULL))),
    CONSTRAINT income_rule_field_check CHECK ((field = ANY (ARRAY['description'::text, 'customerId'::text, 'metadata'::text]))),
    CONSTRAINT income_rule_id_ulid CHECK ((id ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'::text)),
    CONSTRAINT income_rule_match_check CHECK ((match = ANY (ARRAY['exact'::text, 'contains'::text]))),
    CONSTRAINT income_rule_metadata_key_check CHECK (((length(metadata_key) >= 1) AND (length(metadata_key) <= 40))),
    CONSTRAINT income_rule_name_check CHECK (((length(name) >= 1) AND (length(name) <= 160))),
    CONSTRAINT income_rule_pattern_check CHECK (((length(pattern) >= 1) AND (length(pattern) <= 200))),
    CONSTRAINT income_rule_provider_check CHECK ((provider = ANY (ARRAY['bank'::text, 'stripe'::text]))),
    CONSTRAINT income_rule_target_type_check CHECK ((target_type = ANY (ARRAY['employment'::text, 'rental'::text, 'transfer'::text])))
);


--
-- Name: income_rule_dto; Type: VIEW; Schema: stash; Owner: -
--

CREATE VIEW stash.income_rule_dto WITH (security_invoker='true') AS
 SELECT "user",
    id,
    jsonb_build_object('id', id, 'name', name, 'provider', provider, 'field', field, 'metadataKey', metadata_key, 'match', match, 'pattern', pattern, 'connectionId', connection_id, 'accountId', account_id, 'target', jsonb_strip_nulls(jsonb_build_object('type', target_type, 'id', target_id)), 'enabled', enabled) AS data
   FROM stash.income_rule
  WHERE (deleted_at IS NULL);


--
-- Name: stripe_connection; Type: TABLE; Schema: stash; Owner: -
--

CREATE TABLE stash.stripe_connection (
    id text DEFAULT stash.generate_ulid(NULL::text) NOT NULL,
    "user" text NOT NULL,
    remote_id text NOT NULL,
    name text NOT NULL,
    livemode boolean NOT NULL,
    disabled_at timestamp with time zone,
    last_success_at timestamp with time zone,
    last_error_code text,
    failure_count integer DEFAULT 0 NOT NULL,
    next_sync_at timestamp with time zone DEFAULT now() NOT NULL,
    lease_token uuid,
    lease_until timestamp with time zone,
    sync_cursor text,
    sync_from bigint DEFAULT 0 NOT NULL,
    sync_until bigint,
    CONSTRAINT stripe_connection_account_id_check CHECK ((remote_id ~ '^acct_[A-Za-z0-9]+$'::text)),
    CONSTRAINT stripe_connection_check CHECK ((sync_until >= sync_from)),
    CONSTRAINT stripe_connection_check1 CHECK (((lease_token IS NULL) = (lease_until IS NULL))),
    CONSTRAINT stripe_connection_failure_count_check CHECK ((failure_count >= 0)),
    CONSTRAINT stripe_connection_id_ulid CHECK ((id ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'::text)),
    CONSTRAINT stripe_connection_name_check CHECK (((length(name) >= 1) AND (length(name) <= 160))),
    CONSTRAINT stripe_connection_sync_from_check CHECK ((sync_from >= 0))
);


--
-- Name: income_stripe_dto; Type: VIEW; Schema: stash; Owner: -
--

CREATE VIEW stash.income_stripe_dto WITH (security_invoker='true') AS
 SELECT "user",
    id,
    jsonb_build_object('id', id, 'remoteId', remote_id, 'name', name, 'livemode', livemode, 'disabledAt', disabled_at, 'lastSuccessAt', last_success_at, 'lastErrorCode', last_error_code, 'failureCount', failure_count, 'nextSyncAt', next_sync_at, 'syncing', COALESCE((lease_until > now()), false)) AS data
   FROM stash.stripe_connection;


--
-- Name: instance_settings; Type: TABLE; Schema: stash; Owner: -
--

CREATE TABLE stash.instance_settings (
    singleton boolean DEFAULT true NOT NULL,
    currency stash.wealth_currency DEFAULT 'AUD'::text NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT instance_settings_singleton_check CHECK (singleton)
);


--
-- Name: liability; Type: TABLE; Schema: stash; Owner: -
--

CREATE TABLE stash.liability (
    id text DEFAULT stash.generate_ulid(NULL::text) NOT NULL,
    "user" text NOT NULL,
    name text,
    type stash.liability_type NOT NULL,
    start_date date,
    interest_freq smallint DEFAULT '12'::smallint NOT NULL,
    interest_rate_annum real,
    start_balance real NOT NULL,
    min_payment_amount real,
    min_payment_freq stash.money_frequency DEFAULT 'month'::stash.money_frequency,
    accelarated_payment_rate real DEFAULT '0'::real NOT NULL,
    linked_account text,
    modified_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    wealth_start_balance numeric(18,2),
    current_balance numeric(18,2),
    wealth_minimum_payment numeric(18,2),
    wealth_interest_rate numeric(8,4),
    currency text DEFAULT 'AUD'::text NOT NULL,
    wealth_type text,
    wealth_frequency text,
    balance_source text DEFAULT 'manual'::text NOT NULL,
    next_payment_date date,
    end_date date,
    repayment_type text,
    rate_type text,
    synced_fields text[] DEFAULT '{}'::text[] NOT NULL,
    credit_minimum_percentage numeric,
    credit_minimum_floor numeric,
    CONSTRAINT liability_balance_source_check CHECK ((balance_source = ANY (ARRAY['manual'::text, 'bank'::text]))),
    CONSTRAINT liability_bank_source_link CHECK (((balance_source = 'manual'::text) OR (linked_account IS NOT NULL))),
    CONSTRAINT liability_credit_minimum_rule CHECK ((((credit_minimum_percentage IS NULL) AND (credit_minimum_floor IS NULL)) OR ((credit_minimum_percentage IS NOT NULL) AND (credit_minimum_percentage > (0)::numeric) AND (credit_minimum_percentage <= (100)::numeric) AND (scale(credit_minimum_percentage) <= 3) AND ((credit_minimum_floor IS NULL) OR ((credit_minimum_floor >= (0)::numeric) AND (credit_minimum_floor <= ('1000000000000'::bigint)::numeric) AND (scale(credit_minimum_floor) <= 2))) AND (COALESCE(wealth_type, (type)::text) = ANY (ARRAY['credit'::text, 'credit_card'::text])) AND (wealth_frequency IS NOT NULL) AND (wealth_frequency = 'month'::text) AND (NOT ('minimumPayment'::text = ANY (synced_fields)))))),
    CONSTRAINT liability_id_ulid CHECK ((id ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'::text)),
    CONSTRAINT liability_rate_type_check CHECK ((rate_type = ANY (ARRAY['FIXED'::text, 'VARIABLE'::text]))),
    CONSTRAINT liability_repayment_type_check CHECK ((repayment_type = ANY (ARRAY['PRINCIPAL_AND_INTEREST'::text, 'INTEREST_ONLY'::text]))),
    CONSTRAINT liability_synced_fields_check CHECK ((synced_fields <@ ARRAY['interestRate'::text, 'startBalance'::text, 'startDate'::text, 'endDate'::text, 'minimumPayment'::text, 'repaymentType'::text, 'rateType'::text])),
    CONSTRAINT liability_wealth_values CHECK ((((wealth_start_balance IS NULL) OR ((wealth_start_balance >= (0)::numeric) AND (wealth_start_balance < 'Infinity'::numeric))) AND ((current_balance IS NULL) OR ((current_balance >= (0)::numeric) AND (current_balance < 'Infinity'::numeric))) AND ((wealth_minimum_payment IS NULL) OR ((wealth_minimum_payment >= (0)::numeric) AND (wealth_minimum_payment < 'Infinity'::numeric))) AND ((wealth_interest_rate IS NULL) OR ((wealth_interest_rate >= (0)::numeric) AND (wealth_interest_rate <= (100)::numeric))) AND (currency ~ '^[A-Z]{3}$'::text) AND ((wealth_type IS NULL) OR (wealth_type = ANY (ARRAY['mortgage'::text, 'vehicle'::text, 'personal'::text, 'credit'::text, 'other'::text]))) AND ((wealth_frequency IS NULL) OR (wealth_frequency = ANY (ARRAY['week'::text, 'fortnight'::text, 'month'::text, 'two-months'::text, 'quarter'::text, 'year'::text])))))
);


--
-- Name: liability_dto; Type: VIEW; Schema: stash; Owner: -
--

CREATE VIEW stash.liability_dto WITH (security_invoker='true') AS
 SELECT d."user",
    d.id,
    (d.data || jsonb_build_object('balanceSource', l.balance_source, 'effectiveBalance',
        CASE
            WHEN (l.balance_source = 'bank'::text) THEN
            CASE
                WHEN (((a.data ->> 'balance'::text) IS NOT NULL) AND ((a.data ->> 'currency'::text) = l.currency)) THEN GREATEST((- ((a.data ->> 'balance'::text))::numeric), (0)::numeric)
                ELSE NULL::numeric
            END
            ELSE ((d.data ->> 'currentBalance'::text))::numeric
        END, 'bankCredit',
        CASE
            WHEN ((l.balance_source = 'bank'::text) AND ((a.data ->> 'currency'::text) = l.currency)) THEN GREATEST(((a.data ->> 'balance'::text))::numeric, (0)::numeric)
            ELSE (0)::numeric
        END, 'bankFreshness', (a.data ->> 'freshness'::text), 'bankObservedAt', (a.data ->> 'observedAt'::text))) AS data
   FROM ((( SELECT liability."user",
            liability.id,
            jsonb_build_object('id', liability.id, 'name', COALESCE(liability.name, 'Liability'::text), 'type', COALESCE(liability.wealth_type,
                CASE (liability.type)::text
                    WHEN 'car'::text THEN 'vehicle'::text
                    WHEN 'credit_card'::text THEN 'credit'::text
                    WHEN 'loan'::text THEN 'personal'::text
                    ELSE 'other'::text
                END), 'currency', liability.currency, 'startBalance', COALESCE(liability.wealth_start_balance, (liability.start_balance)::numeric), 'currentBalance', COALESCE(liability.current_balance, (liability.start_balance)::numeric), 'interestRate', COALESCE(liability.wealth_interest_rate, (liability.interest_rate_annum)::numeric, (0)::numeric), 'minimumPayment', COALESCE(liability.wealth_minimum_payment, (liability.min_payment_amount)::numeric, (0)::numeric), 'frequency', COALESCE(liability.wealth_frequency,
                CASE (liability.min_payment_freq)::text
                    WHEN 'annum'::text THEN 'year'::text
                    WHEN 'week'::text THEN 'week'::text
                    WHEN 'fortnight'::text THEN 'fortnight'::text
                    ELSE 'month'::text
                END), 'linkedAccountId', liability.linked_account) AS data
           FROM stash.liability
          WHERE (liability.deleted_at IS NULL)) d
     JOIN stash.liability l ON (((l.id = d.id) AND (l."user" = d."user"))))
     LEFT JOIN stash.bank_account_dto a ON (((a.id = l.linked_account) AND (a."user" = l."user"))));


--
-- Name: liability_observation; Type: TABLE; Schema: stash; Owner: -
--

CREATE TABLE stash.liability_observation (
    id text DEFAULT stash.generate_ulid() NOT NULL,
    "user" text NOT NULL,
    liability_id text NOT NULL,
    currency stash.wealth_currency NOT NULL,
    date date NOT NULL,
    observed_at timestamp with time zone NOT NULL,
    balance numeric,
    interest_rate numeric,
    source text NOT NULL,
    CONSTRAINT liability_observation_balance_check CHECK (((balance >= (0)::numeric) AND (balance < 'Infinity'::numeric))),
    CONSTRAINT liability_observation_check CHECK (((balance IS NOT NULL) OR (interest_rate IS NOT NULL))),
    CONSTRAINT liability_observation_interest_rate_check CHECK (((interest_rate >= (0)::numeric) AND (interest_rate <= (100)::numeric))),
    CONSTRAINT liability_observation_source_check CHECK ((source = ANY (ARRAY['bank-balance'::text, 'bank-rate'::text, 'manual'::text, 'payment'::text])))
);


--
-- Name: liability_payment; Type: TABLE; Schema: stash; Owner: -
--

CREATE TABLE stash.liability_payment (
    id text DEFAULT stash.generate_ulid(NULL::text) NOT NULL,
    "user" text NOT NULL,
    liability_id text NOT NULL,
    principal stash.wealth_money NOT NULL,
    interest stash.wealth_money NOT NULL,
    fees stash.wealth_money NOT NULL,
    date date NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT liability_payment_id_ulid CHECK ((id ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'::text))
);


--
-- Name: liability_payment_dto; Type: VIEW; Schema: stash; Owner: -
--

CREATE VIEW stash.liability_payment_dto WITH (security_invoker='true') AS
 SELECT p."user",
    p.id,
    jsonb_build_object('id', p.id, 'liabilityId', p.liability_id, 'liabilityName', COALESCE(l.name, 'Liability'::text), 'currency', l.currency, 'principal', p.principal, 'interest', p.interest, 'fees', p.fees, 'date', p.date) AS data
   FROM (stash.liability_payment p
     JOIN stash.liability l ON (((l.id = p.liability_id) AND (l."user" = p."user"))));


--
-- Name: merchant; Type: TABLE; Schema: stash; Owner: -
--

CREATE TABLE stash.merchant (
    id text DEFAULT stash.generate_ulid(NULL::text) NOT NULL,
    lookup_key text NOT NULL,
    merchant_name text,
    descriptor text NOT NULL,
    country_code text,
    identity jsonb,
    identified_at timestamp with time zone,
    refresh_after timestamp with time zone,
    last_seen_at timestamp with time zone DEFAULT now() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT merchant_check CHECK (((refresh_after IS NULL) OR (refresh_after >= (identified_at + '1 year'::interval)))),
    CONSTRAINT merchant_country_code_check CHECK ((country_code ~ '^[A-Z]{2}$'::text)),
    CONSTRAINT merchant_id_ulid CHECK ((id ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'::text)),
    CONSTRAINT merchant_identity_check CHECK (((identity IS NULL) OR (jsonb_typeof(identity) = 'object'::text)))
);


--
-- Name: merchant_enrichment_job; Type: TABLE; Schema: stash; Owner: -
--

CREATE TABLE stash.merchant_enrichment_job (
    merchant_id text NOT NULL,
    stage text DEFAULT 'identify'::text NOT NULL,
    state text DEFAULT 'pending'::text NOT NULL,
    available_at timestamp with time zone DEFAULT now() NOT NULL,
    attempts integer DEFAULT 0 NOT NULL,
    owner uuid,
    lease_until timestamp with time zone,
    last_error text,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    research_attempt smallint DEFAULT 0 NOT NULL,
    last_attempted_at timestamp with time zone,
    last_completed_at timestamp with time zone,
    CONSTRAINT merchant_enrichment_job_research_attempt_check CHECK (((research_attempt >= 0) AND (research_attempt <= 1))),
    CONSTRAINT merchant_enrichment_job_stage_check CHECK ((stage = ANY (ARRAY['identify'::text, 'fallback'::text, 'logo'::text]))),
    CONSTRAINT merchant_enrichment_job_state_check CHECK ((state = ANY (ARRAY['pending'::text, 'processing'::text, 'idle'::text])))
);


--
-- Name: merchant_logo; Type: TABLE; Schema: stash; Owner: -
--

CREATE TABLE stash.merchant_logo (
    merchant_id text NOT NULL,
    content bytea NOT NULL,
    content_type text NOT NULL,
    sha256 text NOT NULL,
    domain text NOT NULL,
    fetched_at timestamp with time zone DEFAULT now() NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    CONSTRAINT merchant_logo_content_check CHECK (((octet_length(content) >= 12) AND (octet_length(content) <= 262144))),
    CONSTRAINT merchant_logo_content_type_check CHECK ((content_type = ANY (ARRAY['image/webp'::text, 'image/png'::text, 'image/jpeg'::text]))),
    CONSTRAINT merchant_logo_sha256_check CHECK ((sha256 ~ '^[a-f0-9]{64}$'::text))
);


--
-- Name: merchant_provider_usage; Type: TABLE; Schema: stash; Owner: -
--

CREATE TABLE stash.merchant_provider_usage (
    provider text NOT NULL,
    period date NOT NULL,
    used integer DEFAULT 0 NOT NULL,
    CONSTRAINT merchant_provider_usage_provider_check CHECK ((provider = ANY (ARRAY['openai'::text, 'brandfetch_transaction'::text, 'brandfetch_transaction_day'::text]))),
    CONSTRAINT merchant_provider_usage_used_check CHECK ((used >= 0))
);


--
-- Name: notification_job; Type: TABLE; Schema: stash; Owner: -
--

CREATE TABLE stash.notification_job (
    id boolean DEFAULT true NOT NULL,
    last_started_at timestamp with time zone,
    last_finished_at timestamp with time zone,
    status text DEFAULT 'never_run'::text NOT NULL,
    processed integer DEFAULT 0 NOT NULL,
    failures integer DEFAULT 0 NOT NULL,
    CONSTRAINT notification_job_id_check CHECK (id),
    CONSTRAINT notification_job_status_check CHECK ((status = ANY (ARRAY['never_run'::text, 'running'::text, 'complete'::text, 'failed'::text])))
);


--
-- Name: payee; Type: TABLE; Schema: stash; Owner: -
--

CREATE TABLE stash.payee (
    id text DEFAULT stash.generate_ulid(NULL::text) NOT NULL,
    "user" text NOT NULL,
    name text NOT NULL,
    normalized_name text GENERATED ALWAYS AS (lower(btrim(regexp_replace(name, '[[:space:]]+'::text, ' '::text, 'g'::text)))) STORED,
    archived_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT payee_id_check CHECK ((id ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'::text)),
    CONSTRAINT payee_name_check CHECK (((length(name) >= 1) AND (length(name) <= 160) AND (length(btrim(name)) > 0)))
);


--
-- Name: precious_metal_price; Type: TABLE; Schema: stash; Owner: -
--

CREATE TABLE stash.precious_metal_price (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    request_id uuid NOT NULL,
    provider text DEFAULT 'goldapi'::text NOT NULL,
    metal text NOT NULL,
    currency stash.wealth_currency NOT NULL,
    price_date date NOT NULL,
    fetched_at timestamp with time zone DEFAULT now() NOT NULL,
    observed_at timestamp with time zone NOT NULL,
    market_open_at timestamp with time zone,
    exchange text,
    provider_symbol text,
    unit text DEFAULT 'troy_ounce'::text NOT NULL,
    price_per_gram numeric(24,8) NOT NULL,
    price_per_troy_ounce numeric(24,8) NOT NULL,
    open_price numeric(24,8),
    previous_close_price numeric(24,8),
    low_price numeric(24,8),
    high_price numeric(24,8),
    change numeric(24,8),
    change_percent numeric(18,8),
    ask numeric(24,8),
    bid numeric(24,8),
    spread jsonb,
    day_range jsonb,
    price_per_unit jsonb NOT NULL,
    melt_price_per_gram jsonb NOT NULL,
    currency_info jsonb NOT NULL,
    raw_response jsonb NOT NULL,
    CONSTRAINT precious_metal_price_currency_info_check CHECK ((jsonb_typeof(currency_info) = 'object'::text)),
    CONSTRAINT precious_metal_price_melt_price_per_gram_check CHECK ((jsonb_typeof(melt_price_per_gram) = 'object'::text)),
    CONSTRAINT precious_metal_price_metal_check CHECK ((metal = ANY (ARRAY['XAU'::text, 'XAG'::text, 'XPT'::text]))),
    CONSTRAINT precious_metal_price_price_per_gram_check CHECK (((price_per_gram > (0)::numeric) AND (price_per_gram < 'Infinity'::numeric))),
    CONSTRAINT precious_metal_price_price_per_troy_ounce_check CHECK (((price_per_troy_ounce > (0)::numeric) AND (price_per_troy_ounce < 'Infinity'::numeric))),
    CONSTRAINT precious_metal_price_price_per_unit_check CHECK ((jsonb_typeof(price_per_unit) = 'object'::text)),
    CONSTRAINT precious_metal_price_provider_check CHECK ((provider = 'goldapi'::text)),
    CONSTRAINT precious_metal_price_raw_response_check CHECK ((jsonb_typeof(raw_response) = 'object'::text)),
    CONSTRAINT precious_metal_price_unit_check CHECK ((unit = 'troy_ounce'::text))
);


--
-- Name: precious_metal_request; Type: TABLE; Schema: stash; Owner: -
--

CREATE TABLE stash.precious_metal_request (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    price_date date NOT NULL,
    metal text NOT NULL,
    currency stash.wealth_currency NOT NULL,
    started_at timestamp with time zone DEFAULT now() NOT NULL,
    completed_at timestamp with time zone,
    status text DEFAULT 'pending'::text NOT NULL,
    error_code text,
    CONSTRAINT precious_metal_request_error_code_check CHECK ((length(error_code) <= 80)),
    CONSTRAINT precious_metal_request_metal_check CHECK ((metal = ANY (ARRAY['XAU'::text, 'XAG'::text, 'XPT'::text]))),
    CONSTRAINT precious_metal_request_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'complete'::text, 'failed'::text])))
);


--
-- Name: push_subscription; Type: TABLE; Schema: stash; Owner: -
--

CREATE TABLE stash.push_subscription (
    id text DEFAULT stash.generate_ulid(NULL::text) NOT NULL,
    "user" text NOT NULL,
    endpoint_hash text NOT NULL,
    subscription text NOT NULL,
    label text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    last_used_at timestamp with time zone,
    CONSTRAINT push_subscription_id_ulid CHECK ((id ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'::text)),
    CONSTRAINT push_subscription_label_check CHECK (((length(label) >= 1) AND (length(label) <= 80)))
);


--
-- Name: recurring_decision; Type: TABLE; Schema: stash; Owner: -
--

CREATE TABLE stash.recurring_decision (
    "user" text NOT NULL,
    group_key text NOT NULL,
    decision text NOT NULL,
    budget_id text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    id text DEFAULT stash.generate_ulid(NULL::text) NOT NULL,
    CONSTRAINT recurring_decision_decision_check CHECK ((decision = ANY (ARRAY['accepted'::text, 'dismissed'::text]))),
    CONSTRAINT recurring_decision_group_key_check CHECK (((length(group_key) >= 1) AND (length(group_key) <= 200))),
    CONSTRAINT recurring_decision_id_ulid CHECK ((id ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'::text))
);


--
-- Name: redbark_account_details; Type: TABLE; Schema: stash; Owner: -
--

CREATE TABLE stash.redbark_account_details (
    user_redbark_id text NOT NULL,
    account_id text NOT NULL,
    payload jsonb NOT NULL,
    product_name text GENERATED ALWAYS AS ((payload ->> 'product_name'::text)) STORED,
    deposit_rate text GENERATED ALWAYS AS ((payload ->> 'deposit_rate'::text)) STORED,
    lending_rate text GENERATED ALWAYS AS ((payload ->> 'lending_rate'::text)) STORED,
    observed_at timestamp with time zone NOT NULL,
    changed_at timestamp with time zone NOT NULL,
    deleted_at timestamp with time zone,
    id text DEFAULT stash.generate_ulid(NULL::text) NOT NULL,
    CONSTRAINT redbark_account_details_id_ulid CHECK ((id ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'::text)),
    CONSTRAINT redbark_account_details_payload_check CHECK ((jsonb_typeof(payload) = 'object'::text))
);


--
-- Name: redbark_accounts; Type: VIEW; Schema: stash; Owner: -
--

CREATE VIEW stash.redbark_accounts WITH (security_invoker='true') AS
 SELECT u.remote_id AS source_account_id,
    a.id,
    a.payload,
    a.observed_at,
    a.changed_at,
    a.user_redbark_id
   FROM (stash.redbark_account a
     JOIN stash.user_redbark u ON ((u.id = a.user_redbark_id)))
  WHERE (a.deleted_at IS NULL);


--
-- Name: redbark_category; Type: TABLE; Schema: stash; Owner: -
--

CREATE TABLE stash.redbark_category (
    user_redbark_id text NOT NULL,
    remote_id text NOT NULL,
    payload jsonb NOT NULL,
    name text GENERATED ALWAYS AS ((payload ->> 'name'::text)) STORED,
    source_parent_id text GENERATED ALWAYS AS ((payload ->> 'parent'::text)) STORED,
    parent_id text,
    icon text GENERATED ALWAYS AS ((payload ->> 'icon'::text)) STORED,
    color text GENERATED ALWAYS AS ((payload ->> 'color'::text)) STORED,
    "position" integer GENERATED ALWAYS AS (((payload ->> 'position'::text))::integer) STORED,
    archived boolean GENERATED ALWAYS AS (((payload ->> 'archived'::text))::boolean) STORED,
    observed_at timestamp with time zone NOT NULL,
    changed_at timestamp with time zone NOT NULL,
    deleted_at timestamp with time zone,
    tabler_icon text,
    id text DEFAULT stash.generate_ulid(NULL::text) NOT NULL,
    CONSTRAINT redbark_category_id_ulid CHECK ((id ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'::text)),
    CONSTRAINT redbark_category_payload_check CHECK ((jsonb_typeof(payload) = 'object'::text))
);


--
-- Name: redbark_consumer_cycle; Type: TABLE; Schema: stash; Owner: -
--

CREATE TABLE stash.redbark_consumer_cycle (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    source_account_id text NOT NULL,
    scheduled_hour timestamp with time zone NOT NULL,
    started_at timestamp with time zone DEFAULT now() NOT NULL,
    finished_at timestamp with time zone,
    status text DEFAULT 'running'::text NOT NULL,
    CONSTRAINT redbark_consumer_cycle_status_check CHECK ((status = ANY (ARRAY['running'::text, 'succeeded'::text, 'partial'::text])))
);


--
-- Name: redbark_consumer_health; Type: VIEW; Schema: stash; Owner: -
--

CREATE VIEW stash.redbark_consumer_health AS
SELECT
    NULL::uuid AS id,
    NULL::text AS source_account_id,
    NULL::timestamp with time zone AS scheduled_hour,
    NULL::timestamp with time zone AS started_at,
    NULL::timestamp with time zone AS finished_at,
    NULL::text AS status,
    NULL::bigint AS task_count,
    NULL::bigint AS pending,
    NULL::bigint AS failed,
    NULL::bigint AS skipped,
    NULL::numeric AS rows_seen,
    NULL::timestamp with time zone AS next_attempt_at;


--
-- Name: redbark_consumer_lease; Type: TABLE; Schema: stash; Owner: -
--

CREATE TABLE stash.redbark_consumer_lease (
    id boolean DEFAULT true NOT NULL,
    owner uuid NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    CONSTRAINT redbark_consumer_lease_id_check CHECK (id)
);


--
-- Name: redbark_consumer_task; Type: TABLE; Schema: stash; Owner: -
--

CREATE TABLE stash.redbark_consumer_task (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    cycle_id uuid NOT NULL,
    job_key text NOT NULL,
    kind text NOT NULL,
    scope_id text DEFAULT ''::text NOT NULL,
    spec jsonb NOT NULL,
    state jsonb DEFAULT '{}'::jsonb NOT NULL,
    reconcile boolean DEFAULT false NOT NULL,
    priority integer DEFAULT 50 NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL,
    available_at timestamp with time zone DEFAULT now() NOT NULL,
    revision integer DEFAULT 0 NOT NULL,
    attempts integer DEFAULT 0 NOT NULL,
    pages integer DEFAULT 0 NOT NULL,
    rows_seen bigint DEFAULT 0 NOT NULL,
    error_code text,
    request_id text,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT redbark_consumer_task_spec_check CHECK ((jsonb_typeof(spec) = 'object'::text)),
    CONSTRAINT redbark_consumer_task_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'completed'::text, 'skipped'::text, 'failed'::text])))
);


--
-- Name: redbark_holding; Type: TABLE; Schema: stash; Owner: -
--

CREATE TABLE stash.redbark_holding (
    user_redbark_id text NOT NULL,
    account_id text NOT NULL,
    remote_id text NOT NULL,
    payload jsonb NOT NULL,
    remote_instrument_id text GENERATED ALWAYS AS ((payload ->> 'instrument_id'::text)) STORED,
    symbol text GENERATED ALWAYS AS ((payload ->> 'symbol'::text)) STORED,
    name text GENERATED ALWAYS AS ((payload ->> 'name'::text)) STORED,
    currency text GENERATED ALWAYS AS ((payload ->> 'currency'::text)) STORED,
    quantity numeric GENERATED ALWAYS AS (((payload ->> 'quantity'::text))::numeric) STORED,
    observed_at timestamp with time zone NOT NULL,
    changed_at timestamp with time zone NOT NULL,
    deleted_at timestamp with time zone,
    id text DEFAULT stash.generate_ulid(NULL::text) NOT NULL,
    CONSTRAINT redbark_holding_id_ulid CHECK ((id ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'::text)),
    CONSTRAINT redbark_holding_payload_check CHECK ((jsonb_typeof(payload) = 'object'::text))
);


--
-- Name: redbark_institution; Type: TABLE; Schema: stash; Owner: -
--

CREATE TABLE stash.redbark_institution (
    user_redbark_id text NOT NULL,
    provider text NOT NULL,
    remote_id text NOT NULL,
    payload jsonb NOT NULL,
    name text GENERATED ALWAYS AS ((payload ->> 'name'::text)) STORED,
    logo text GENERATED ALWAYS AS ((payload ->> 'logo'::text)) STORED,
    country text GENERATED ALWAYS AS ((payload ->> 'country'::text)) STORED,
    type text GENERATED ALWAYS AS ((payload ->> 'type'::text)) STORED,
    available boolean GENERATED ALWAYS AS (((payload ->> 'available'::text))::boolean) STORED,
    directory_observed_at timestamp with time zone,
    observed_at timestamp with time zone NOT NULL,
    changed_at timestamp with time zone NOT NULL,
    deleted_at timestamp with time zone,
    id text DEFAULT stash.generate_ulid(NULL::text) NOT NULL,
    CONSTRAINT redbark_institution_id_ulid CHECK ((id ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'::text)),
    CONSTRAINT redbark_institution_payload_check CHECK ((jsonb_typeof(payload) = 'object'::text))
);


--
-- Name: redbark_trade; Type: TABLE; Schema: stash; Owner: -
--

CREATE TABLE stash.redbark_trade (
    user_redbark_id text NOT NULL,
    account_id text NOT NULL,
    remote_id text NOT NULL,
    payload jsonb NOT NULL,
    symbol text GENERATED ALWAYS AS ((payload ->> 'symbol'::text)) STORED,
    type text GENERATED ALWAYS AS ((payload ->> 'type'::text)) STORED,
    currency text GENERATED ALWAYS AS ((payload ->> 'currency'::text)) STORED,
    quantity numeric GENERATED ALWAYS AS (((payload ->> 'quantity'::text))::numeric) STORED,
    trade_date text GENERATED ALWAYS AS ((payload ->> 'trade_date'::text)) STORED,
    settlement_date text GENERATED ALWAYS AS ((payload ->> 'settlement_date'::text)) STORED,
    observed_at timestamp with time zone NOT NULL,
    changed_at timestamp with time zone NOT NULL,
    deleted_at timestamp with time zone,
    id text DEFAULT stash.generate_ulid(NULL::text) NOT NULL,
    CONSTRAINT redbark_trade_id_ulid CHECK ((id ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'::text)),
    CONSTRAINT redbark_trade_payload_check CHECK ((jsonb_typeof(payload) = 'object'::text))
);


--
-- Name: redbark_transaction; Type: TABLE; Schema: stash; Owner: -
--

CREATE TABLE stash.redbark_transaction (
    user_redbark_id text NOT NULL,
    account_id text NOT NULL,
    remote_id text NOT NULL,
    payload jsonb NOT NULL,
    category_id text,
    source_category_id text GENERATED ALWAYS AS ((payload ->> 'category'::text)) STORED,
    date text GENERATED ALWAYS AS ((payload ->> 'date'::text)) STORED,
    status text GENERATED ALWAYS AS ((payload ->> 'status'::text)) STORED,
    description text GENERATED ALWAYS AS ((payload ->> 'description'::text)) STORED,
    amount numeric GENERATED ALWAYS AS (((payload #>> '{amount,amount}'::text[]))::numeric) STORED,
    currency text GENERATED ALWAYS AS ((payload #>> '{amount,currency}'::text[])) STORED,
    observed_at timestamp with time zone NOT NULL,
    changed_at timestamp with time zone NOT NULL,
    deleted_at timestamp with time zone,
    merchant_name text GENERATED ALWAYS AS ((payload ->> 'merchant_name'::text)) STORED,
    merchant_category_code text GENERATED ALWAYS AS ((payload ->> 'merchant_category_code'::text)) STORED,
    reference text GENERATED ALWAYS AS ((payload ->> 'reference'::text)) STORED,
    extended_description text GENERATED ALWAYS AS ((payload ->> 'extended_description'::text)) STORED,
    merchant_id text,
    merchant_rule_id text,
    merchant_rule_version text,
    id text DEFAULT stash.generate_ulid(NULL::text) NOT NULL,
    CONSTRAINT merchant_rule_provenance CHECK (((merchant_rule_id IS NULL) OR (merchant_rule_version IS NOT NULL))),
    CONSTRAINT redbark_transaction_id_ulid CHECK ((id ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'::text)),
    CONSTRAINT redbark_transaction_merchant_rule_id_check CHECK (((merchant_rule_id ~ '^[a-z0-9]+(-[a-z0-9]+)*$'::text) AND (length(merchant_rule_id) <= 100))),
    CONSTRAINT redbark_transaction_merchant_rule_version_check CHECK ((merchant_rule_version ~ '^[a-f0-9]{64}$'::text)),
    CONSTRAINT redbark_transaction_payload_check CHECK ((jsonb_typeof(payload) = 'object'::text))
);


--
-- Name: redbark_transactions; Type: VIEW; Schema: stash; Owner: -
--

CREATE VIEW stash.redbark_transactions WITH (security_invoker='true') AS
 SELECT u.remote_id AS source_account_id,
    t.account_id,
    t.id,
    t.date,
    t.status,
    t.payload,
    t.observed_at,
    t.changed_at,
    t.user_redbark_id,
    t.merchant_name,
    t.merchant_category_code,
    t.reference,
    t.extended_description,
    t.merchant_id,
    m.identity AS merchant_identity
   FROM ((stash.redbark_transaction t
     JOIN stash.user_redbark u ON ((u.id = t.user_redbark_id)))
     LEFT JOIN stash.merchant m ON ((m.id = t.merchant_id)))
  WHERE (t.deleted_at IS NULL);


--
-- Name: session; Type: TABLE; Schema: stash; Owner: -
--

CREATE TABLE stash.session (
    "sessionToken" text NOT NULL,
    "userId" text NOT NULL,
    expires timestamp(3) without time zone NOT NULL,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "updatedAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: stripe_attempt; Type: TABLE; Schema: stash; Owner: -
--

CREATE TABLE stash.stripe_attempt (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    "user" text NOT NULL,
    kind text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT stripe_attempt_kind_check CHECK ((kind = ANY (ARRAY['authorize'::text, 'sync'::text])))
);


--
-- Name: stripe_transaction; Type: TABLE; Schema: stash; Owner: -
--

CREATE TABLE stash.stripe_transaction (
    connection_id text NOT NULL,
    "user" text NOT NULL,
    remote_id text NOT NULL,
    date timestamp with time zone NOT NULL,
    amount bigint NOT NULL,
    fee bigint NOT NULL,
    net bigint NOT NULL,
    currency stash.wealth_currency NOT NULL,
    status text NOT NULL,
    type text NOT NULL,
    reporting_category text NOT NULL,
    source_id text,
    customer_id text,
    description text NOT NULL,
    metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
    observed_at timestamp with time zone DEFAULT now() NOT NULL,
    id text DEFAULT stash.generate_ulid(NULL::text) NOT NULL,
    related_source_id text,
    CONSTRAINT stripe_transaction_amount_check CHECK ((abs((amount)::numeric) <= ('9007199254740991'::bigint)::numeric)),
    CONSTRAINT stripe_transaction_check CHECK (((abs((net)::numeric) <= ('9007199254740991'::bigint)::numeric) AND ((net)::numeric = ((amount)::numeric - (fee)::numeric)))),
    CONSTRAINT stripe_transaction_customer_id_check CHECK ((length(customer_id) <= 255)),
    CONSTRAINT stripe_transaction_date_check CHECK (isfinite(date)),
    CONSTRAINT stripe_transaction_description_check CHECK ((length(description) <= 4000)),
    CONSTRAINT stripe_transaction_fee_check CHECK ((abs((fee)::numeric) <= ('9007199254740991'::bigint)::numeric)),
    CONSTRAINT stripe_transaction_id_check CHECK (((length(remote_id) >= 1) AND (length(remote_id) <= 255))),
    CONSTRAINT stripe_transaction_id_ulid CHECK ((id ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'::text)),
    CONSTRAINT stripe_transaction_metadata_check CHECK (((jsonb_typeof(metadata) = 'object'::text) AND (octet_length((metadata)::text) <= 200000))),
    CONSTRAINT stripe_transaction_reporting_category_check CHECK ((length(reporting_category) <= 100)),
    CONSTRAINT stripe_transaction_source_id_check CHECK ((length(source_id) <= 255)),
    CONSTRAINT stripe_transaction_status_check CHECK ((status = ANY (ARRAY['available'::text, 'pending'::text]))),
    CONSTRAINT stripe_transaction_type_check CHECK (((length(type) >= 1) AND (length(type) <= 100)))
);


--
-- Name: super_account; Type: TABLE; Schema: stash; Owner: -
--

CREATE TABLE stash.super_account (
    id text DEFAULT stash.generate_ulid(NULL::text) NOT NULL,
    "user" text NOT NULL,
    name text NOT NULL,
    currency stash.wealth_currency DEFAULT 'AUD'::text NOT NULL,
    balance stash.wealth_money NOT NULL,
    balance_date date NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT super_account_id_ulid CHECK ((id ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'::text)),
    CONSTRAINT super_account_name_check CHECK (((length(name) >= 1) AND (length(name) <= 160)))
);


--
-- Name: super_account_dto; Type: VIEW; Schema: stash; Owner: -
--

CREATE VIEW stash.super_account_dto WITH (security_invoker='true') AS
 SELECT "user",
    id,
    jsonb_build_object('id', id, 'name', name, 'currency', currency, 'balance', balance, 'balanceDate', balance_date) AS data
   FROM stash.super_account;


--
-- Name: super_contribution; Type: TABLE; Schema: stash; Owner: -
--

CREATE TABLE stash.super_contribution (
    id text DEFAULT stash.generate_ulid(NULL::text) NOT NULL,
    "user" text NOT NULL,
    account_id text NOT NULL,
    type text NOT NULL,
    amount stash.wealth_money NOT NULL,
    tax stash.wealth_money NOT NULL,
    date date NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT super_contribution_check CHECK (((tax)::numeric <= (amount)::numeric)),
    CONSTRAINT super_contribution_id_ulid CHECK ((id ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'::text)),
    CONSTRAINT super_contribution_type_check CHECK ((type = ANY (ARRAY['employer'::text, 'salary-sacrifice'::text, 'personal'::text])))
);


--
-- Name: super_contribution_dto; Type: VIEW; Schema: stash; Owner: -
--

CREATE VIEW stash.super_contribution_dto WITH (security_invoker='true') AS
 SELECT c."user",
    c.id,
    jsonb_build_object('id', c.id, 'accountId', c.account_id, 'accountName', a.name, 'currency', a.currency, 'type', c.type, 'amount', c.amount, 'tax', c.tax, 'date', c.date) AS data
   FROM (stash.super_contribution c
     JOIN stash.super_account a ON (((a.id = c.account_id) AND (a."user" = c."user"))));


--
-- Name: trade; Type: TABLE; Schema: stash; Owner: -
--

CREATE TABLE stash.trade (
    id text DEFAULT stash.generate_ulid(NULL::text) NOT NULL,
    "user" text NOT NULL,
    holding_id text NOT NULL,
    side text NOT NULL,
    units stash.wealth_precision NOT NULL,
    price stash.wealth_precision NOT NULL,
    fees stash.wealth_money NOT NULL,
    date date NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT trade_id_ulid CHECK ((id ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'::text)),
    CONSTRAINT trade_side_check CHECK ((side = ANY (ARRAY['buy'::text, 'sell'::text]))),
    CONSTRAINT trade_units_check CHECK (((units)::numeric > (0)::numeric))
);


--
-- Name: trade_dto; Type: VIEW; Schema: stash; Owner: -
--

CREATE VIEW stash.trade_dto WITH (security_invoker='true') AS
 SELECT t."user",
    t.id,
    jsonb_build_object('id', t.id, 'holdingId', t.holding_id, 'holdingName', h.name, 'currency', h.currency, 'side', t.side, 'units', t.units, 'price', t.price, 'fees', t.fees, 'date', t.date) AS data
   FROM (stash.trade t
     JOIN stash.holding h ON (((h.id = t.holding_id) AND (h."user" = t."user"))));


--
-- Name: transaction_annotation; Type: TABLE; Schema: stash; Owner: -
--

CREATE TABLE stash.transaction_annotation (
    "user" text NOT NULL,
    user_redbark_id text NOT NULL,
    account_id text NOT NULL,
    transaction_id text NOT NULL,
    category text NOT NULL,
    note text DEFAULT ''::text NOT NULL,
    is_transfer boolean DEFAULT false NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    id text DEFAULT stash.generate_ulid(NULL::text) NOT NULL,
    budget_id text,
    CONSTRAINT transaction_annotation_category_check CHECK (((length(category) >= 1) AND (length(category) <= 100))),
    CONSTRAINT transaction_annotation_id_ulid CHECK ((id ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'::text)),
    CONSTRAINT transaction_annotation_note_check CHECK ((length(note) <= 1000))
);


--
-- Name: transaction_category; Type: TABLE; Schema: stash; Owner: -
--

CREATE TABLE stash.transaction_category (
    id text NOT NULL,
    name text NOT NULL,
    group_name text NOT NULL,
    group_position integer NOT NULL,
    "position" integer NOT NULL,
    colour text,
    icon text,
    active boolean DEFAULT true NOT NULL,
    CONSTRAINT transaction_category_group_position_check CHECK ((group_position >= 0)),
    CONSTRAINT transaction_category_name_check CHECK (((length(TRIM(BOTH FROM name)) >= 1) AND (length(TRIM(BOTH FROM name)) <= 100))),
    CONSTRAINT transaction_category_position_check CHECK (("position" >= 0))
);


--
-- Name: transaction_rule; Type: TABLE; Schema: stash; Owner: -
--

CREATE TABLE stash.transaction_rule (
    id text DEFAULT stash.generate_ulid(NULL::text) NOT NULL,
    "user" text NOT NULL,
    name text NOT NULL,
    pattern text NOT NULL,
    category text NOT NULL,
    direction text DEFAULT 'any'::text NOT NULL,
    is_transfer boolean DEFAULT false NOT NULL,
    enabled boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    conditions jsonb,
    CONSTRAINT transaction_rule_category_check CHECK (((length(category) >= 1) AND (length(category) <= 100))),
    CONSTRAINT transaction_rule_conditions_check CHECK (((conditions IS NULL) OR (conditions = 'null'::jsonb) OR (stash.transaction_rule_conditions_valid(conditions) AND (pattern = (conditions #>> '{0,0}'::text[]))))),
    CONSTRAINT transaction_rule_direction_check CHECK ((direction = ANY (ARRAY['any'::text, 'income'::text, 'expense'::text]))),
    CONSTRAINT transaction_rule_id_ulid CHECK ((id ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'::text)),
    CONSTRAINT transaction_rule_name_check CHECK (((length(name) >= 1) AND (length(name) <= 120))),
    CONSTRAINT transaction_rule_pattern_check CHECK (((length(pattern) >= 1) AND (length(pattern) <= 160) AND ((length(pattern) >= 2) OR (ascii(pattern) > 65535))))
);


--
-- Name: user; Type: TABLE; Schema: stash; Owner: -
--

CREATE TABLE stash."user" (
    id text NOT NULL,
    name text,
    email text NOT NULL,
    "emailVerified" timestamp(3) without time zone,
    image text,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "updatedAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    username text NOT NULL,
    password text,
    currency text DEFAULT 'AUD'::text,
    redbark_api_key text,
    year_of_birth bigint
);


--
-- Name: user_preferences; Type: TABLE; Schema: stash; Owner: -
--

CREATE TABLE stash.user_preferences (
    "user" text NOT NULL,
    modified_at timestamp with time zone DEFAULT now() NOT NULL,
    start_of_week smallint DEFAULT '0'::smallint NOT NULL,
    cash_savings_target bigint,
    asset_alloc_etf real DEFAULT '30'::real NOT NULL,
    asset_alloc_securities real DEFAULT '10'::real NOT NULL,
    asset_alloc_crypto real DEFAULT '0'::real NOT NULL,
    asset_alloc_cash real DEFAULT '60'::real NOT NULL,
    eoy_cash_goal real,
    assumed_securities_market_return real DEFAULT '6.8'::real NOT NULL,
    au_capital_gains_short_term_tax_rate real DEFAULT '32'::real,
    au_capital_gains_long_term_tax_rate real DEFAULT '16'::real,
    au_income_tax_rate stash.au_tax_brackets DEFAULT '30'::stash.au_tax_brackets,
    emergency_fund_months smallint DEFAULT '6'::smallint,
    crypto_trans_fee real,
    crypto_pricing_source stash.crypto_price_source,
    au_mls_surcharge_payable boolean DEFAULT true NOT NULL,
    au_medicare_exemption stash.au_medicare_exemption_type DEFAULT 'none'::stash.au_medicare_exemption_type NOT NULL,
    au_tax_nonresident boolean DEFAULT false NOT NULL,
    au_tax_working_holiday_maker boolean DEFAULT false NOT NULL,
    is_stripe_integration_enabled boolean DEFAULT false NOT NULL,
    stripe_api_key text,
    is_has_private_health boolean,
    use_historical_loan_rate_scenarios boolean DEFAULT true NOT NULL
);


--
-- Name: user_role; Type: TABLE; Schema: stash; Owner: -
--

CREATE TABLE stash.user_role (
    "user" text NOT NULL,
    role text DEFAULT 'user'::text NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT user_role_role_check CHECK ((role = ANY (ARRAY['admin'::text, 'user'::text])))
);


--
-- Name: verification_token; Type: TABLE; Schema: stash; Owner: -
--

CREATE TABLE stash.verification_token (
    identifier text NOT NULL,
    token text NOT NULL,
    expires timestamp(3) without time zone NOT NULL
);


--
-- Name: wealth_goal; Type: TABLE; Schema: stash; Owner: -
--

CREATE TABLE stash.wealth_goal (
    id text DEFAULT stash.generate_ulid(NULL::text) NOT NULL,
    "user" text NOT NULL,
    name text NOT NULL,
    currency stash.wealth_currency DEFAULT 'AUD'::text NOT NULL,
    target_amount stash.wealth_money NOT NULL,
    saved_amount stash.wealth_money NOT NULL,
    target_date date,
    deleted_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT wealth_goal_id_ulid CHECK ((id ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'::text)),
    CONSTRAINT wealth_goal_name_check CHECK (((length(name) >= 1) AND (length(name) <= 160))),
    CONSTRAINT wealth_goal_target_amount_check CHECK (((target_amount)::numeric > (0)::numeric))
);


--
-- Name: wealth_goal_dto; Type: VIEW; Schema: stash; Owner: -
--

CREATE VIEW stash.wealth_goal_dto WITH (security_invoker='true') AS
 SELECT "user",
    id,
    jsonb_build_object('id', id, 'name', name, 'currency', currency, 'targetAmount', target_amount, 'savedAmount', saved_amount, 'targetDate', target_date) AS data
   FROM stash.wealth_goal
  WHERE (deleted_at IS NULL);


--
-- Name: wealth_planning; Type: TABLE; Schema: stash; Owner: -
--

CREATE TABLE stash.wealth_planning (
    "user" text NOT NULL,
    annual_income stash.wealth_money NOT NULL,
    annual_expenses stash.wealth_money NOT NULL,
    retirement_age integer NOT NULL,
    current_age integer NOT NULL,
    expected_return numeric(6,3) NOT NULL,
    inflation numeric(6,3) NOT NULL,
    withdrawal_rate numeric(6,3) NOT NULL,
    include_super boolean NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT wealth_planning_current_age_check CHECK (((current_age >= 18) AND (current_age <= 100))),
    CONSTRAINT wealth_planning_expected_return_check CHECK (((expected_return >= ('-20'::integer)::numeric) AND (expected_return <= (30)::numeric))),
    CONSTRAINT wealth_planning_inflation_check CHECK (((inflation >= (0)::numeric) AND (inflation <= (20)::numeric))),
    CONSTRAINT wealth_planning_retirement_age_check CHECK (((retirement_age >= 18) AND (retirement_age <= 100))),
    CONSTRAINT wealth_planning_withdrawal_rate_check CHECK (((withdrawal_rate > (0)::numeric) AND (withdrawal_rate <= (20)::numeric)))
);


--
-- Name: wealth_request; Type: TABLE; Schema: stash; Owner: -
--

CREATE TABLE stash.wealth_request (
    "user" text NOT NULL,
    request_id uuid NOT NULL,
    command jsonb NOT NULL,
    result jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: wealth_snapshot; Type: TABLE; Schema: stash; Owner: -
--

CREATE TABLE stash.wealth_snapshot (
    id text DEFAULT stash.generate_ulid(NULL::text) NOT NULL,
    "user" text NOT NULL,
    date date NOT NULL,
    currency stash.wealth_currency DEFAULT 'AUD'::text NOT NULL,
    assets stash.wealth_money NOT NULL,
    liabilities stash.wealth_money NOT NULL,
    super stash.wealth_money NOT NULL,
    excluded_currencies text[] NOT NULL,
    incomplete boolean NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    net_worth numeric GENERATED ALWAYS AS ((((assets)::numeric + (super)::numeric) - (liabilities)::numeric)) STORED,
    capture_kind text DEFAULT 'manual'::text NOT NULL,
    details jsonb,
    CONSTRAINT wealth_snapshot_capture_kind CHECK ((capture_kind = ANY (ARRAY['manual'::text, 'daily'::text, 'monthly'::text]))),
    CONSTRAINT wealth_snapshot_id_ulid CHECK ((id ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'::text)),
    CONSTRAINT wealth_snapshot_monthly_details CHECK ((((capture_kind <> 'monthly'::text) AND (details IS NULL)) OR ((capture_kind = 'monthly'::text) AND (EXTRACT(day FROM date) = (1)::numeric) AND (details IS NOT NULL) AND (details @> '{"version": 1}'::jsonb) AND (jsonb_typeof((details -> 'assets'::text)) = 'array'::text) AND (jsonb_typeof((details -> 'accounts'::text)) = 'array'::text) AND (jsonb_typeof((details -> 'holdings'::text)) = 'array'::text) AND (jsonb_typeof((details -> 'superAccounts'::text)) = 'array'::text) AND (jsonb_typeof((details -> 'liabilities'::text)) = 'array'::text) AND (details ?& ARRAY['assets'::text, 'accounts'::text, 'holdings'::text, 'superAccounts'::text, 'liabilities'::text]))))
);


--
-- Name: wealth_snapshot_dto; Type: VIEW; Schema: stash; Owner: -
--

CREATE VIEW stash.wealth_snapshot_dto WITH (security_invoker='true') AS
 SELECT "user",
    id,
    jsonb_build_object('id', id, 'date', date, 'currency', currency, 'assets', assets, 'liabilities', liabilities, 'super', super, 'excludedCurrencies', excluded_currencies, 'incomplete', incomplete) AS data
   FROM stash.wealth_snapshot;


--
-- Name: wealth_snapshot_job; Type: TABLE; Schema: stash; Owner: -
--

CREATE TABLE stash.wealth_snapshot_job (
    "user" text NOT NULL,
    last_attempt_at timestamp with time zone NOT NULL,
    snapshot_date date NOT NULL,
    status text NOT NULL,
    error_code text,
    CONSTRAINT wealth_snapshot_job_status_check CHECK ((status = ANY (ARRAY['complete'::text, 'failed'::text])))
);


--
-- Name: account Account_pkey; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.account
    ADD CONSTRAINT "Account_pkey" PRIMARY KEY (provider, "providerAccountId");


--
-- Name: authenticator Authenticator_credentialID_key; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.authenticator
    ADD CONSTRAINT "Authenticator_credentialID_key" UNIQUE ("credentialID");


--
-- Name: authenticator Authenticator_pkey; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.authenticator
    ADD CONSTRAINT "Authenticator_pkey" PRIMARY KEY ("userId", "credentialID");


--
-- Name: session Session_pkey; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.session
    ADD CONSTRAINT "Session_pkey" PRIMARY KEY ("sessionToken");


--
-- Name: user User_email_key; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash."user"
    ADD CONSTRAINT "User_email_key" UNIQUE (email);


--
-- Name: user User_pkey; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash."user"
    ADD CONSTRAINT "User_pkey" PRIMARY KEY (id);


--
-- Name: user User_username_key; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash."user"
    ADD CONSTRAINT "User_username_key" UNIQUE (username);


--
-- Name: verification_token VerificationToken_pkey; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.verification_token
    ADD CONSTRAINT "VerificationToken_pkey" PRIMARY KEY (identifier, token);


--
-- Name: application_audit application_audit_pkey; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.application_audit
    ADD CONSTRAINT application_audit_pkey PRIMARY KEY (id);


--
-- Name: application_settings application_settings_pkey; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.application_settings
    ADD CONSTRAINT application_settings_pkey PRIMARY KEY (id);


--
-- Name: asset_valuation asset_valuation_pkey; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.asset_valuation
    ADD CONSTRAINT asset_valuation_pkey PRIMARY KEY (id);


--
-- Name: budget_allocation budget_allocation_pkey; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.budget_allocation
    ADD CONSTRAINT budget_allocation_pkey PRIMARY KEY (id);


--
-- Name: budget_assignment budget_assignment_pkey; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.budget_assignment
    ADD CONSTRAINT budget_assignment_pkey PRIMARY KEY (id);


--
-- Name: budget_assignment budget_assignment_user_source_key_key; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.budget_assignment
    ADD CONSTRAINT budget_assignment_user_source_key_key UNIQUE ("user", source_key);


--
-- Name: budget_editor_state budget_editor_state_pkey; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.budget_editor_state
    ADD CONSTRAINT budget_editor_state_pkey PRIMARY KEY ("user");


--
-- Name: budget_matching_rule budget_matching_rule_pkey; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.budget_matching_rule
    ADD CONSTRAINT budget_matching_rule_pkey PRIMARY KEY (id);


--
-- Name: budget_matching_rule budget_matching_rule_user_source_key_key; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.budget_matching_rule
    ADD CONSTRAINT budget_matching_rule_user_source_key_key UNIQUE ("user", source_key);


--
-- Name: budget budget_pkey; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.budget
    ADD CONSTRAINT budget_pkey PRIMARY KEY (id);


--
-- Name: dividend dividend_pkey; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.dividend
    ADD CONSTRAINT dividend_pkey PRIMARY KEY (id);


--
-- Name: employer employer_pkey; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.employer
    ADD CONSTRAINT employer_pkey PRIMARY KEY (id);


--
-- Name: employment employment_pkey; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.employment
    ADD CONSTRAINT employment_pkey PRIMARY KEY (id);


--
-- Name: holding holding_pkey; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.holding
    ADD CONSTRAINT holding_pkey PRIMARY KEY (id);


--
-- Name: holding holding_user_id_key; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.holding
    ADD CONSTRAINT holding_user_id_key UNIQUE ("user", id);


--
-- Name: holding holding_user_symbol_type_currency_key; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.holding
    ADD CONSTRAINT holding_user_symbol_type_currency_key UNIQUE ("user", symbol, type, currency);


--
-- Name: income_assignment income_assignment_pkey; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.income_assignment
    ADD CONSTRAINT income_assignment_pkey PRIMARY KEY (id);


--
-- Name: income_assignment income_assignment_user_provider_connection_id_account_id_tr_key; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.income_assignment
    ADD CONSTRAINT income_assignment_user_provider_connection_id_account_id_tr_key UNIQUE ("user", provider, connection_id, account_id, transaction_id);


--
-- Name: income_request income_request_pkey; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.income_request
    ADD CONSTRAINT income_request_pkey PRIMARY KEY ("user", request_id);


--
-- Name: income_rule income_rule_pkey; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.income_rule
    ADD CONSTRAINT income_rule_pkey PRIMARY KEY (id);


--
-- Name: instance_settings instance_settings_pkey; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.instance_settings
    ADD CONSTRAINT instance_settings_pkey PRIMARY KEY (singleton);


--
-- Name: liability_observation liability_observation_liability_id_source_currency_date_key; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.liability_observation
    ADD CONSTRAINT liability_observation_liability_id_source_currency_date_key UNIQUE (liability_id, source, currency, date);


--
-- Name: liability_observation liability_observation_pkey; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.liability_observation
    ADD CONSTRAINT liability_observation_pkey PRIMARY KEY (id);


--
-- Name: liability_payment liability_payment_pkey; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.liability_payment
    ADD CONSTRAINT liability_payment_pkey PRIMARY KEY (id);


--
-- Name: liability liability_pkey; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.liability
    ADD CONSTRAINT liability_pkey PRIMARY KEY (id);


--
-- Name: merchant_enrichment_job merchant_enrichment_job_pkey; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.merchant_enrichment_job
    ADD CONSTRAINT merchant_enrichment_job_pkey PRIMARY KEY (merchant_id);


--
-- Name: merchant_logo merchant_logo_pkey; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.merchant_logo
    ADD CONSTRAINT merchant_logo_pkey PRIMARY KEY (merchant_id);


--
-- Name: merchant merchant_lookup_key_key; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.merchant
    ADD CONSTRAINT merchant_lookup_key_key UNIQUE (lookup_key);


--
-- Name: merchant merchant_pkey; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.merchant
    ADD CONSTRAINT merchant_pkey PRIMARY KEY (id);


--
-- Name: merchant_provider_usage merchant_provider_usage_pkey; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.merchant_provider_usage
    ADD CONSTRAINT merchant_provider_usage_pkey PRIMARY KEY (provider, period);


--
-- Name: notification_delivery notification_delivery_pkey; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.notification_delivery
    ADD CONSTRAINT notification_delivery_pkey PRIMARY KEY (id);


--
-- Name: notification_delivery notification_delivery_user_channel_dedupe_key_key; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.notification_delivery
    ADD CONSTRAINT notification_delivery_user_channel_dedupe_key_key UNIQUE ("user", channel, dedupe_key);


--
-- Name: notification_job notification_job_pkey; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.notification_job
    ADD CONSTRAINT notification_job_pkey PRIMARY KEY (id);


--
-- Name: notification_preference notification_preference_pkey; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.notification_preference
    ADD CONSTRAINT notification_preference_pkey PRIMARY KEY ("user");


--
-- Name: other_asset other_asset_pkey; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.other_asset
    ADD CONSTRAINT other_asset_pkey PRIMARY KEY (id);


--
-- Name: payee payee_pkey; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.payee
    ADD CONSTRAINT payee_pkey PRIMARY KEY (id);


--
-- Name: payee payee_user_id_key; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.payee
    ADD CONSTRAINT payee_user_id_key UNIQUE ("user", id);


--
-- Name: payee payee_user_normalized_name_key; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.payee
    ADD CONSTRAINT payee_user_normalized_name_key UNIQUE ("user", normalized_name);


--
-- Name: precious_metal_price precious_metal_price_metal_currency_price_date_key; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.precious_metal_price
    ADD CONSTRAINT precious_metal_price_metal_currency_price_date_key UNIQUE (metal, currency, price_date);


--
-- Name: precious_metal_price precious_metal_price_pkey; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.precious_metal_price
    ADD CONSTRAINT precious_metal_price_pkey PRIMARY KEY (id);


--
-- Name: precious_metal_price precious_metal_price_request_id_key; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.precious_metal_price
    ADD CONSTRAINT precious_metal_price_request_id_key UNIQUE (request_id);


--
-- Name: precious_metal_request precious_metal_request_pkey; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.precious_metal_request
    ADD CONSTRAINT precious_metal_request_pkey PRIMARY KEY (id);


--
-- Name: precious_metal_request precious_metal_request_price_date_metal_key; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.precious_metal_request
    ADD CONSTRAINT precious_metal_request_price_date_metal_key UNIQUE (price_date, metal);


--
-- Name: property property_pkey; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.property
    ADD CONSTRAINT property_pkey PRIMARY KEY (id);


--
-- Name: push_subscription push_subscription_endpoint_hash_key; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.push_subscription
    ADD CONSTRAINT push_subscription_endpoint_hash_key UNIQUE (endpoint_hash);


--
-- Name: push_subscription push_subscription_pkey; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.push_subscription
    ADD CONSTRAINT push_subscription_pkey PRIMARY KEY (id);


--
-- Name: recurring_decision recurring_decision_pkey; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.recurring_decision
    ADD CONSTRAINT recurring_decision_pkey PRIMARY KEY (id);


--
-- Name: recurring_decision recurring_decision_user_group_key_key; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.recurring_decision
    ADD CONSTRAINT recurring_decision_user_group_key_key UNIQUE ("user", group_key);


--
-- Name: redbark_account_details redbark_account_details_pkey; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.redbark_account_details
    ADD CONSTRAINT redbark_account_details_pkey PRIMARY KEY (id);


--
-- Name: redbark_account_details redbark_account_details_user_redbark_id_account_id_key; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.redbark_account_details
    ADD CONSTRAINT redbark_account_details_user_redbark_id_account_id_key UNIQUE (user_redbark_id, account_id);


--
-- Name: redbark_account redbark_account_pkey; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.redbark_account
    ADD CONSTRAINT redbark_account_pkey PRIMARY KEY (id);


--
-- Name: redbark_account redbark_account_user_redbark_id_id_key; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.redbark_account
    ADD CONSTRAINT redbark_account_user_redbark_id_id_key UNIQUE (user_redbark_id, id);


--
-- Name: redbark_account redbark_account_user_redbark_id_remote_id_key; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.redbark_account
    ADD CONSTRAINT redbark_account_user_redbark_id_remote_id_key UNIQUE (user_redbark_id, remote_id);


--
-- Name: redbark_balance redbark_balance_pkey; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.redbark_balance
    ADD CONSTRAINT redbark_balance_pkey PRIMARY KEY (id);


--
-- Name: redbark_balance redbark_balance_user_redbark_id_account_id_key; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.redbark_balance
    ADD CONSTRAINT redbark_balance_user_redbark_id_account_id_key UNIQUE (user_redbark_id, account_id);


--
-- Name: redbark_category redbark_category_pkey; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.redbark_category
    ADD CONSTRAINT redbark_category_pkey PRIMARY KEY (id);


--
-- Name: redbark_category redbark_category_user_redbark_id_id_key; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.redbark_category
    ADD CONSTRAINT redbark_category_user_redbark_id_id_key UNIQUE (user_redbark_id, id);


--
-- Name: redbark_category redbark_category_user_redbark_id_remote_id_key; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.redbark_category
    ADD CONSTRAINT redbark_category_user_redbark_id_remote_id_key UNIQUE (user_redbark_id, remote_id);


--
-- Name: redbark_consumer_cycle redbark_consumer_cycle_pkey; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.redbark_consumer_cycle
    ADD CONSTRAINT redbark_consumer_cycle_pkey PRIMARY KEY (id);


--
-- Name: redbark_consumer_cycle redbark_consumer_cycle_source_account_id_scheduled_hour_key; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.redbark_consumer_cycle
    ADD CONSTRAINT redbark_consumer_cycle_source_account_id_scheduled_hour_key UNIQUE (source_account_id, scheduled_hour);


--
-- Name: redbark_consumer_lease redbark_consumer_lease_pkey; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.redbark_consumer_lease
    ADD CONSTRAINT redbark_consumer_lease_pkey PRIMARY KEY (id);


--
-- Name: redbark_consumer_task redbark_consumer_task_cycle_id_job_key_key; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.redbark_consumer_task
    ADD CONSTRAINT redbark_consumer_task_cycle_id_job_key_key UNIQUE (cycle_id, job_key);


--
-- Name: redbark_consumer_task redbark_consumer_task_pkey; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.redbark_consumer_task
    ADD CONSTRAINT redbark_consumer_task_pkey PRIMARY KEY (id);


--
-- Name: redbark_holding redbark_holding_pkey; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.redbark_holding
    ADD CONSTRAINT redbark_holding_pkey PRIMARY KEY (id);


--
-- Name: redbark_holding redbark_holding_user_redbark_id_account_id_remote_id_key; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.redbark_holding
    ADD CONSTRAINT redbark_holding_user_redbark_id_account_id_remote_id_key UNIQUE (user_redbark_id, account_id, remote_id);


--
-- Name: redbark_institution redbark_institution_pkey; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.redbark_institution
    ADD CONSTRAINT redbark_institution_pkey PRIMARY KEY (id);


--
-- Name: redbark_institution redbark_institution_user_redbark_id_provider_id_key; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.redbark_institution
    ADD CONSTRAINT redbark_institution_user_redbark_id_provider_id_key UNIQUE (user_redbark_id, provider, id);


--
-- Name: redbark_institution redbark_institution_user_redbark_id_provider_remote_id_key; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.redbark_institution
    ADD CONSTRAINT redbark_institution_user_redbark_id_provider_remote_id_key UNIQUE (user_redbark_id, provider, remote_id);


--
-- Name: redbark_resource redbark_resource_pkey; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.redbark_resource
    ADD CONSTRAINT redbark_resource_pkey PRIMARY KEY (source_account_id, kind, scope_id, resource_id);


--
-- Name: redbark_trade redbark_trade_pkey; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.redbark_trade
    ADD CONSTRAINT redbark_trade_pkey PRIMARY KEY (id);


--
-- Name: redbark_trade redbark_trade_user_redbark_id_account_id_remote_id_key; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.redbark_trade
    ADD CONSTRAINT redbark_trade_user_redbark_id_account_id_remote_id_key UNIQUE (user_redbark_id, account_id, remote_id);


--
-- Name: redbark_transaction redbark_transaction_pkey; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.redbark_transaction
    ADD CONSTRAINT redbark_transaction_pkey PRIMARY KEY (id);


--
-- Name: redbark_transaction redbark_transaction_user_redbark_id_account_id_remote_id_key; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.redbark_transaction
    ADD CONSTRAINT redbark_transaction_user_redbark_id_account_id_remote_id_key UNIQUE (user_redbark_id, account_id, remote_id);


--
-- Name: rental_income rental_income_pkey; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.rental_income
    ADD CONSTRAINT rental_income_pkey PRIMARY KEY (id);


--
-- Name: stripe_attempt stripe_attempt_pkey; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.stripe_attempt
    ADD CONSTRAINT stripe_attempt_pkey PRIMARY KEY (id);


--
-- Name: stripe_connection stripe_connection_pkey; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.stripe_connection
    ADD CONSTRAINT stripe_connection_pkey PRIMARY KEY (id);


--
-- Name: stripe_connection stripe_connection_user_account_id_livemode_key; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.stripe_connection
    ADD CONSTRAINT stripe_connection_user_account_id_livemode_key UNIQUE ("user", remote_id, livemode);


--
-- Name: stripe_connection stripe_connection_user_id_key; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.stripe_connection
    ADD CONSTRAINT stripe_connection_user_id_key UNIQUE ("user", id);


--
-- Name: stripe_transaction stripe_transaction_connection_id_remote_id_key; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.stripe_transaction
    ADD CONSTRAINT stripe_transaction_connection_id_remote_id_key UNIQUE (connection_id, remote_id);


--
-- Name: stripe_transaction stripe_transaction_pkey; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.stripe_transaction
    ADD CONSTRAINT stripe_transaction_pkey PRIMARY KEY (id);


--
-- Name: super_account super_account_pkey; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.super_account
    ADD CONSTRAINT super_account_pkey PRIMARY KEY (id);


--
-- Name: super_account super_account_user_id_key; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.super_account
    ADD CONSTRAINT super_account_user_id_key UNIQUE ("user", id);


--
-- Name: super_contribution super_contribution_pkey; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.super_contribution
    ADD CONSTRAINT super_contribution_pkey PRIMARY KEY (id);


--
-- Name: trade trade_pkey; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.trade
    ADD CONSTRAINT trade_pkey PRIMARY KEY (id);


--
-- Name: transaction_annotation transaction_annotation_pkey; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.transaction_annotation
    ADD CONSTRAINT transaction_annotation_pkey PRIMARY KEY (id);


--
-- Name: transaction_annotation transaction_annotation_user_user_redbark_id_account_id_tran_key; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.transaction_annotation
    ADD CONSTRAINT transaction_annotation_user_user_redbark_id_account_id_tran_key UNIQUE ("user", user_redbark_id, account_id, transaction_id);


--
-- Name: transaction_category transaction_category_name_key; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.transaction_category
    ADD CONSTRAINT transaction_category_name_key UNIQUE (name);


--
-- Name: transaction_category transaction_category_pkey; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.transaction_category
    ADD CONSTRAINT transaction_category_pkey PRIMARY KEY (id);


--
-- Name: transaction_rule transaction_rule_pkey; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.transaction_rule
    ADD CONSTRAINT transaction_rule_pkey PRIMARY KEY (id);


--
-- Name: user_preferences user_preferences_pkey; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.user_preferences
    ADD CONSTRAINT user_preferences_pkey PRIMARY KEY ("user");


--
-- Name: user_redbark user_redbark_id_user_key; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.user_redbark
    ADD CONSTRAINT user_redbark_id_user_key UNIQUE (id, "user");


--
-- Name: user_redbark user_redbark_pkey; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.user_redbark
    ADD CONSTRAINT user_redbark_pkey PRIMARY KEY (id);


--
-- Name: user_redbark user_redbark_user_account_key; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.user_redbark
    ADD CONSTRAINT user_redbark_user_account_key UNIQUE ("user", remote_id);


--
-- Name: user_role user_role_pkey; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.user_role
    ADD CONSTRAINT user_role_pkey PRIMARY KEY ("user");


--
-- Name: vehicle vehicle_pkey; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.vehicle
    ADD CONSTRAINT vehicle_pkey PRIMARY KEY (id);


--
-- Name: wealth_goal wealth_goal_pkey; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.wealth_goal
    ADD CONSTRAINT wealth_goal_pkey PRIMARY KEY (id);


--
-- Name: wealth_planning wealth_planning_pkey; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.wealth_planning
    ADD CONSTRAINT wealth_planning_pkey PRIMARY KEY ("user");


--
-- Name: wealth_request wealth_request_pkey; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.wealth_request
    ADD CONSTRAINT wealth_request_pkey PRIMARY KEY ("user", request_id);


--
-- Name: wealth_snapshot_job wealth_snapshot_job_pkey; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.wealth_snapshot_job
    ADD CONSTRAINT wealth_snapshot_job_pkey PRIMARY KEY ("user");


--
-- Name: wealth_snapshot wealth_snapshot_pkey; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.wealth_snapshot
    ADD CONSTRAINT wealth_snapshot_pkey PRIMARY KEY (id);


--
-- Name: wealth_snapshot wealth_snapshot_user_date_currency_key; Type: CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.wealth_snapshot
    ADD CONSTRAINT wealth_snapshot_user_date_currency_key UNIQUE ("user", date, currency);


--
-- Name: Account_userId_idx; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX "Account_userId_idx" ON stash.account USING btree ("userId");


--
-- Name: Session_expires_idx; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX "Session_expires_idx" ON stash.session USING btree (expires);


--
-- Name: Session_userId_idx; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX "Session_userId_idx" ON stash.session USING btree ("userId");


--
-- Name: VerificationToken_expires_idx; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX "VerificationToken_expires_idx" ON stash.verification_token USING btree (expires);


--
-- Name: application_audit_actor_idx; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX application_audit_actor_idx ON stash.application_audit USING btree (actor);


--
-- Name: application_audit_created_idx; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX application_audit_created_idx ON stash.application_audit USING btree (created_at DESC);


--
-- Name: asset_valuation_chronology; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX asset_valuation_chronology ON stash.asset_valuation USING btree ("user", kind, asset_id, date DESC);


--
-- Name: asset_valuation_metal_day; Type: INDEX; Schema: stash; Owner: -
--

CREATE UNIQUE INDEX asset_valuation_metal_day ON stash.asset_valuation USING btree (asset_id, date) WHERE (metal_price_id IS NOT NULL);


--
-- Name: asset_valuation_metal_quote; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX asset_valuation_metal_quote ON stash.asset_valuation USING btree (metal_price_id) WHERE (metal_price_id IS NOT NULL);


--
-- Name: asset_valuation_owner; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX asset_valuation_owner ON stash.asset_valuation USING btree ("user", id);


--
-- Name: budget_allocation_account; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX budget_allocation_account ON stash.budget_allocation USING btree (account_id);


--
-- Name: budget_allocation_goal; Type: INDEX; Schema: stash; Owner: -
--

CREATE UNIQUE INDEX budget_allocation_goal ON stash.budget_allocation USING btree ("user", goal_id) WHERE (deleted_at IS NULL);


--
-- Name: budget_allocation_goal_reference; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX budget_allocation_goal_reference ON stash.budget_allocation USING btree (goal_id);


--
-- Name: budget_allocation_owner; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX budget_allocation_owner ON stash.budget_allocation USING btree ("user") WHERE (deleted_at IS NULL);


--
-- Name: budget_allocation_owner_account_idx; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX budget_allocation_owner_account_idx ON stash.budget_allocation USING btree ("user", account_id);


--
-- Name: budget_allocation_owner_goal_idx; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX budget_allocation_owner_goal_idx ON stash.budget_allocation USING btree ("user", goal_id);


--
-- Name: budget_allocation_preset; Type: INDEX; Schema: stash; Owner: -
--

CREATE UNIQUE INDEX budget_allocation_preset ON stash.budget_allocation USING btree ("user", preset) WHERE ((preset <> 'custom'::text) AND (deleted_at IS NULL));


--
-- Name: budget_allocation_remainder; Type: INDEX; Schema: stash; Owner: -
--

CREATE UNIQUE INDEX budget_allocation_remainder ON stash.budget_allocation USING btree ("user") WHERE ((mode = 'remainder'::text) AND enabled AND (deleted_at IS NULL));


--
-- Name: budget_assignment_account; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX budget_assignment_account ON stash.budget_assignment USING btree (account_id);


--
-- Name: budget_assignment_owner_account_idx; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX budget_assignment_owner_account_idx ON stash.budget_assignment USING btree ("user", account_id);


--
-- Name: budget_assignment_payee; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX budget_assignment_payee ON stash.budget_assignment USING btree ("user", payee_id) WHERE (payee_id IS NOT NULL);


--
-- Name: budget_owner_id; Type: INDEX; Schema: stash; Owner: -
--

CREATE UNIQUE INDEX budget_owner_id ON stash.budget USING btree ("user", id);


--
-- Name: dividend_holding_idx; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX dividend_holding_idx ON stash.dividend USING btree ("user", holding_id);


--
-- Name: dividend_owner; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX dividend_owner ON stash.dividend USING btree ("user", id);


--
-- Name: employer_income_owner; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX employer_income_owner ON stash.employer USING btree ("user", id);


--
-- Name: employment_employer_idx; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX employment_employer_idx ON stash.employment USING btree (employer);


--
-- Name: employment_income_owner; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX employment_income_owner ON stash.employment USING btree ("user", id);


--
-- Name: employment_pay_account_idx; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX employment_pay_account_idx ON stash.employment USING btree ("user", linked_pay_account);


--
-- Name: income_request_rate; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX income_request_rate ON stash.income_request USING btree ("user", created_at DESC);


--
-- Name: income_rule_owner; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX income_rule_owner ON stash.income_rule USING btree ("user", id) WHERE (deleted_at IS NULL);


--
-- Name: income_rule_owner_all_idx; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX income_rule_owner_all_idx ON stash.income_rule USING btree ("user", id);


--
-- Name: liability_linked_account_idx; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX liability_linked_account_idx ON stash.liability USING btree ("user", linked_account);


--
-- Name: liability_observation_owner_date; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX liability_observation_owner_date ON stash.liability_observation USING btree ("user", date, id);


--
-- Name: liability_owner_id; Type: INDEX; Schema: stash; Owner: -
--

CREATE UNIQUE INDEX liability_owner_id ON stash.liability USING btree ("user", id);


--
-- Name: liability_payment_chronology; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX liability_payment_chronology ON stash.liability_payment USING btree ("user", liability_id, date DESC);


--
-- Name: liability_payment_owner; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX liability_payment_owner ON stash.liability_payment USING btree ("user", id);


--
-- Name: merchant_enrichment_idle_due; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX merchant_enrichment_idle_due ON stash.merchant_enrichment_job USING btree (available_at, merchant_id) WHERE (state = 'idle'::text);


--
-- Name: merchant_enrichment_quota_cooldown; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX merchant_enrichment_quota_cooldown ON stash.merchant_enrichment_job USING btree (stage, available_at DESC) WHERE (last_error = 'provider_insufficient_quota'::text);


--
-- Name: merchant_enrichment_ready; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX merchant_enrichment_ready ON stash.merchant_enrichment_job USING btree (available_at, merchant_id) WHERE (state <> 'idle'::text);


--
-- Name: merchant_logo_expiry; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX merchant_logo_expiry ON stash.merchant_logo USING btree (expires_at);


--
-- Name: notification_delivery_created_idx; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX notification_delivery_created_idx ON stash.notification_delivery USING btree (created_at DESC);


--
-- Name: notification_delivery_device_idx; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX notification_delivery_device_idx ON stash.notification_delivery USING btree ("user", device_id);


--
-- Name: notification_delivery_due_idx; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX notification_delivery_due_idx ON stash.notification_delivery USING btree (available_at) WHERE (status = 'pending'::text);


--
-- Name: notification_delivery_user_idx; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX notification_delivery_user_idx ON stash.notification_delivery USING btree ("user", created_at DESC);


--
-- Name: notification_preference_due_idx; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX notification_preference_due_idx ON stash.notification_preference USING btree (next_scan_at);


--
-- Name: other_asset_liability_idx; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX other_asset_liability_idx ON stash.other_asset USING btree ("user", linked_liability);


--
-- Name: other_asset_metal_quote; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX other_asset_metal_quote ON stash.other_asset USING btree (metal_price_id) WHERE (metal_price_id IS NOT NULL);


--
-- Name: other_asset_metal_sync; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX other_asset_metal_sync ON stash.other_asset USING btree (currency, asset_type) WHERE ((deleted_at IS NULL) AND (asset_type <> 'other'::text));


--
-- Name: other_asset_owner; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX other_asset_owner ON stash.other_asset USING btree ("user", id);


--
-- Name: precious_metal_price_latest; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX precious_metal_price_latest ON stash.precious_metal_price USING btree (currency, metal, observed_at DESC, price_date DESC);


--
-- Name: precious_metal_request_month; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX precious_metal_request_month ON stash.precious_metal_request USING btree (started_at);


--
-- Name: property_loan1_liability_idx; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX property_loan1_liability_idx ON stash.property USING btree ("user", loan1_linked_liability);


--
-- Name: property_loan2_liability_idx; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX property_loan2_liability_idx ON stash.property USING btree ("user", loan2_linked_liability);


--
-- Name: property_loan3_liability_idx; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX property_loan3_liability_idx ON stash.property USING btree ("user", loan3_linked_liability);


--
-- Name: property_loan4_liability_idx; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX property_loan4_liability_idx ON stash.property USING btree ("user", loan4_linked_liability);


--
-- Name: property_owner_id; Type: INDEX; Schema: stash; Owner: -
--

CREATE UNIQUE INDEX property_owner_id ON stash.property USING btree ("user", id);


--
-- Name: property_wealth_owner; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX property_wealth_owner ON stash.property USING btree ("user", id) WHERE (deleted_at IS NULL);


--
-- Name: push_subscription_owner_id; Type: INDEX; Schema: stash; Owner: -
--

CREATE UNIQUE INDEX push_subscription_owner_id ON stash.push_subscription USING btree ("user", id);


--
-- Name: push_subscription_user_idx; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX push_subscription_user_idx ON stash.push_subscription USING btree ("user");


--
-- Name: recurring_decision_budget_idx; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX recurring_decision_budget_idx ON stash.recurring_decision USING btree ("user", budget_id);


--
-- Name: redbark_account_institution_idx; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX redbark_account_institution_idx ON stash.redbark_account USING btree (user_redbark_id, provider, institution_id);


--
-- Name: redbark_account_owner_id; Type: INDEX; Schema: stash; Owner: -
--

CREATE UNIQUE INDEX redbark_account_owner_id ON stash.redbark_account USING btree ("user", id);


--
-- Name: redbark_account_owner_idx; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX redbark_account_owner_idx ON stash.redbark_account USING btree (user_redbark_id, "user");


--
-- Name: redbark_account_user_idx; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX redbark_account_user_idx ON stash.redbark_account USING btree ("user");


--
-- Name: redbark_category_parent_idx; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX redbark_category_parent_idx ON stash.redbark_category USING btree (user_redbark_id, parent_id);


--
-- Name: redbark_category_source_parent_idx; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX redbark_category_source_parent_idx ON stash.redbark_category USING btree (user_redbark_id, source_parent_id);


--
-- Name: redbark_consumer_pending; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX redbark_consumer_pending ON stash.redbark_consumer_task USING btree (cycle_id, available_at, priority, id) WHERE (status = 'pending'::text);


--
-- Name: redbark_consumer_scope; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX redbark_consumer_scope ON stash.redbark_consumer_task USING btree (cycle_id, kind, scope_id);


--
-- Name: redbark_one_running_cycle; Type: INDEX; Schema: stash; Owner: -
--

CREATE UNIQUE INDEX redbark_one_running_cycle ON stash.redbark_consumer_cycle USING btree (source_account_id) WHERE (status = 'running'::text);


--
-- Name: redbark_resource_active_scope; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX redbark_resource_active_scope ON stash.redbark_resource USING btree (source_account_id, kind, scope_id, resource_id) WHERE (deleted_at IS NULL);


--
-- Name: redbark_resource_transaction_date; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX redbark_resource_transaction_date ON stash.redbark_resource USING btree (source_account_id, scope_id, ((payload ->> 'date'::text)) DESC, resource_id) WHERE ((kind = 'transaction'::text) AND (deleted_at IS NULL));


--
-- Name: redbark_trade_date_idx; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX redbark_trade_date_idx ON stash.redbark_trade USING btree (user_redbark_id, account_id, trade_date DESC, id) WHERE (deleted_at IS NULL);


--
-- Name: redbark_transaction_active_merchant_rules_idx; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX redbark_transaction_active_merchant_rules_idx ON stash.redbark_transaction USING btree (merchant_id, merchant_rule_version) WHERE (deleted_at IS NULL);


--
-- Name: redbark_transaction_bill_matching; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX redbark_transaction_bill_matching ON stash.redbark_transaction USING btree (user_redbark_id, date, account_id, id) WHERE ((deleted_at IS NULL) AND (amount < (0)::numeric));


--
-- Name: redbark_transaction_category_idx; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX redbark_transaction_category_idx ON stash.redbark_transaction USING btree (user_redbark_id, category_id);


--
-- Name: redbark_transaction_date_idx; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX redbark_transaction_date_idx ON stash.redbark_transaction USING btree (user_redbark_id, account_id, date DESC, id) WHERE (deleted_at IS NULL);


--
-- Name: redbark_transaction_income; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX redbark_transaction_income ON stash.redbark_transaction USING btree (user_redbark_id, date, account_id, remote_id) WHERE ((deleted_at IS NULL) AND (status = 'posted'::text) AND (amount > (0)::numeric));


--
-- Name: redbark_transaction_merchant; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX redbark_transaction_merchant ON stash.redbark_transaction USING btree (merchant_id, user_redbark_id);


--
-- Name: redbark_transaction_rule_version_idx; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX redbark_transaction_rule_version_idx ON stash.redbark_transaction USING btree (merchant_rule_version NULLS FIRST, user_redbark_id, account_id, remote_id) WHERE (deleted_at IS NULL);


--
-- Name: redbark_transaction_scope_id; Type: INDEX; Schema: stash; Owner: -
--

CREATE UNIQUE INDEX redbark_transaction_scope_id ON stash.redbark_transaction USING btree (user_redbark_id, account_id, id);


--
-- Name: redbark_transaction_source_category_idx; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX redbark_transaction_source_category_idx ON stash.redbark_transaction USING btree (user_redbark_id, source_category_id);


--
-- Name: rental_income_account_idx; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX rental_income_account_idx ON stash.rental_income USING btree ("user", linked_account);


--
-- Name: rental_income_owner; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX rental_income_owner ON stash.rental_income USING btree ("user", id);


--
-- Name: rental_income_property_idx; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX rental_income_property_idx ON stash.rental_income USING btree ("user", property_id);


--
-- Name: stripe_attempt_owner; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX stripe_attempt_owner ON stash.stripe_attempt USING btree ("user", kind, created_at DESC);


--
-- Name: stripe_connection_due; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX stripe_connection_due ON stash.stripe_connection USING btree (next_sync_at) WHERE (disabled_at IS NULL);


--
-- Name: stripe_transaction_income; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX stripe_transaction_income ON stash.stripe_transaction USING btree ("user", date DESC, connection_id, remote_id);


--
-- Name: stripe_transaction_owner_connection_idx; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX stripe_transaction_owner_connection_idx ON stash.stripe_transaction USING btree ("user", connection_id);


--
-- Name: stripe_transaction_pending; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX stripe_transaction_pending ON stash.stripe_transaction USING btree ("user", connection_id, observed_at) WHERE (status = 'pending'::text);


--
-- Name: stripe_transaction_source_idx; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX stripe_transaction_source_idx ON stash.stripe_transaction USING btree ("user", connection_id, source_id) WHERE (source_id IS NOT NULL);


--
-- Name: super_contribution_chronology; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX super_contribution_chronology ON stash.super_contribution USING btree ("user", account_id, date DESC);


--
-- Name: super_contribution_owner; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX super_contribution_owner ON stash.super_contribution USING btree ("user", id);


--
-- Name: trade_chronology; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX trade_chronology ON stash.trade USING btree ("user", holding_id, date DESC);


--
-- Name: trade_owner; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX trade_owner ON stash.trade USING btree ("user", id);


--
-- Name: transaction_annotation_budget_id_idx; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX transaction_annotation_budget_id_idx ON stash.transaction_annotation USING btree (budget_id) WHERE (budget_id IS NOT NULL);


--
-- Name: transaction_annotation_transaction_idx; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX transaction_annotation_transaction_idx ON stash.transaction_annotation USING btree (user_redbark_id, account_id, transaction_id);


--
-- Name: transaction_category_name_case_insensitive; Type: INDEX; Schema: stash; Owner: -
--

CREATE UNIQUE INDEX transaction_category_name_case_insensitive ON stash.transaction_category USING btree (lower(name));


--
-- Name: transaction_rule_user_idx; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX transaction_rule_user_idx ON stash.transaction_rule USING btree ("user", created_at);


--
-- Name: user_redbark_account_id_idx; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX user_redbark_account_id_idx ON stash.user_redbark USING btree (remote_id);


--
-- Name: vehicle_insurance_budget_idx; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX vehicle_insurance_budget_idx ON stash.vehicle USING btree ("user", insurance_linked_budget);


--
-- Name: vehicle_liability_idx; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX vehicle_liability_idx ON stash.vehicle USING btree ("user", loan_linked_liability);


--
-- Name: vehicle_registration_budget_idx; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX vehicle_registration_budget_idx ON stash.vehicle USING btree ("user", registration_linked_budget);


--
-- Name: vehicle_servicing_budget_idx; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX vehicle_servicing_budget_idx ON stash.vehicle USING btree ("user", servicing_linked_budget);


--
-- Name: vehicle_wealth_owner; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX vehicle_wealth_owner ON stash.vehicle USING btree ("user", id) WHERE (deleted_at IS NULL);


--
-- Name: wealth_goal_owner_id; Type: INDEX; Schema: stash; Owner: -
--

CREATE UNIQUE INDEX wealth_goal_owner_id ON stash.wealth_goal USING btree ("user", id);


--
-- Name: wealth_request_rate; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX wealth_request_rate ON stash.wealth_request USING btree ("user", created_at DESC);


--
-- Name: wealth_snapshot_monthly_owner_date; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX wealth_snapshot_monthly_owner_date ON stash.wealth_snapshot USING btree ("user", date DESC, currency) WHERE (capture_kind = 'monthly'::text);


--
-- Name: wealth_snapshot_owner; Type: INDEX; Schema: stash; Owner: -
--

CREATE INDEX wealth_snapshot_owner ON stash.wealth_snapshot USING btree ("user", id);


--
-- Name: redbark_consumer_health _RETURN; Type: RULE; Schema: stash; Owner: -
--

CREATE OR REPLACE VIEW stash.redbark_consumer_health WITH (security_invoker='true') AS
 SELECT c.id,
    c.source_account_id,
    c.scheduled_hour,
    c.started_at,
    c.finished_at,
    c.status,
    count(t.id) AS task_count,
    count(t.id) FILTER (WHERE (t.status = 'pending'::text)) AS pending,
    count(t.id) FILTER (WHERE (t.status = 'failed'::text)) AS failed,
    count(t.id) FILTER (WHERE (t.status = 'skipped'::text)) AS skipped,
    COALESCE(sum(t.rows_seen), (0)::numeric) AS rows_seen,
    min(t.available_at) FILTER (WHERE (t.status = 'pending'::text)) AS next_attempt_at
   FROM (stash.redbark_consumer_cycle c
     LEFT JOIN stash.redbark_consumer_task t ON ((t.cycle_id = c.id)))
  GROUP BY c.id;


--
-- Name: account Account_set_updatedAt; Type: TRIGGER; Schema: stash; Owner: -
--

CREATE TRIGGER "Account_set_updatedAt" BEFORE UPDATE ON stash.account FOR EACH ROW EXECUTE FUNCTION stash.set_updated_at();


--
-- Name: session Session_set_updatedAt; Type: TRIGGER; Schema: stash; Owner: -
--

CREATE TRIGGER "Session_set_updatedAt" BEFORE UPDATE ON stash.session FOR EACH ROW EXECUTE FUNCTION stash.set_updated_at();


--
-- Name: user User_set_updatedAt; Type: TRIGGER; Schema: stash; Owner: -
--

CREATE TRIGGER "User_set_updatedAt" BEFORE UPDATE ON stash."user" FOR EACH ROW EXECUTE FUNCTION stash.set_updated_at();


--
-- Name: budget_assignment budget_editor_assignment; Type: TRIGGER; Schema: stash; Owner: -
--

CREATE TRIGGER budget_editor_assignment AFTER INSERT OR DELETE OR UPDATE ON stash.budget_assignment FOR EACH ROW EXECUTE FUNCTION stash.invalidate_budget_editor();


--
-- Name: budget budget_editor_budget; Type: TRIGGER; Schema: stash; Owner: -
--

CREATE TRIGGER budget_editor_budget AFTER INSERT OR DELETE OR UPDATE ON stash.budget FOR EACH ROW EXECUTE FUNCTION stash.invalidate_budget_editor();


--
-- Name: employment budget_editor_employment; Type: TRIGGER; Schema: stash; Owner: -
--

CREATE TRIGGER budget_editor_employment AFTER INSERT OR DELETE OR UPDATE ON stash.employment FOR EACH ROW EXECUTE FUNCTION stash.invalidate_budget_editor();


--
-- Name: liability budget_editor_liability; Type: TRIGGER; Schema: stash; Owner: -
--

CREATE TRIGGER budget_editor_liability AFTER INSERT OR DELETE OR UPDATE ON stash.liability FOR EACH ROW EXECUTE FUNCTION stash.invalidate_budget_editor();


--
-- Name: budget_matching_rule budget_editor_matching; Type: TRIGGER; Schema: stash; Owner: -
--

CREATE TRIGGER budget_editor_matching AFTER INSERT OR DELETE OR UPDATE ON stash.budget_matching_rule FOR EACH ROW EXECUTE FUNCTION stash.invalidate_budget_editor();


--
-- Name: rental_income budget_editor_rental; Type: TRIGGER; Schema: stash; Owner: -
--

CREATE TRIGGER budget_editor_rental AFTER INSERT OR DELETE OR UPDATE ON stash.rental_income FOR EACH ROW EXECUTE FUNCTION stash.invalidate_budget_editor();


--
-- Name: employment employment_income_links; Type: TRIGGER; Schema: stash; Owner: -
--

CREATE TRIGGER employment_income_links BEFORE INSERT OR UPDATE ON stash.employment FOR EACH ROW EXECUTE FUNCTION stash.income_validate_links();


--
-- Name: income_assignment income_assignment_links; Type: TRIGGER; Schema: stash; Owner: -
--

CREATE TRIGGER income_assignment_links BEFORE INSERT OR UPDATE ON stash.income_assignment FOR EACH ROW EXECUTE FUNCTION stash.income_validate_links();


--
-- Name: income_rule income_rule_links; Type: TRIGGER; Schema: stash; Owner: -
--

CREATE TRIGGER income_rule_links BEFORE INSERT OR UPDATE ON stash.income_rule FOR EACH ROW EXECUTE FUNCTION stash.income_validate_links();


--
-- Name: redbark_balance liability_bank_balance_observation; Type: TRIGGER; Schema: stash; Owner: -
--

CREATE TRIGGER liability_bank_balance_observation AFTER INSERT OR UPDATE OF payload, observed_at, deleted_at ON stash.redbark_balance FOR EACH ROW EXECUTE FUNCTION stash.capture_liability_bank_change();


--
-- Name: redbark_account_details liability_bank_terms_observation; Type: TRIGGER; Schema: stash; Owner: -
--

CREATE TRIGGER liability_bank_terms_observation AFTER INSERT OR UPDATE OF payload, observed_at, deleted_at ON stash.redbark_account_details FOR EACH ROW EXECUTE FUNCTION stash.capture_liability_bank_change();


--
-- Name: liability liability_wealth_links; Type: TRIGGER; Schema: stash; Owner: -
--

CREATE TRIGGER liability_wealth_links BEFORE INSERT OR UPDATE ON stash.liability FOR EACH ROW EXECUTE FUNCTION stash.wealth_validate_links();


--
-- Name: redbark_transaction merchant_link; Type: TRIGGER; Schema: stash; Owner: -
--

CREATE TRIGGER merchant_link BEFORE INSERT OR UPDATE OF payload, deleted_at ON stash.redbark_transaction FOR EACH ROW EXECUTE FUNCTION stash.merchant_link_transaction();


--
-- Name: redbark_transaction merchant_rule_invalidate; Type: TRIGGER; Schema: stash; Owner: -
--

CREATE TRIGGER merchant_rule_invalidate BEFORE INSERT OR UPDATE OF payload, deleted_at ON stash.redbark_transaction FOR EACH ROW EXECUTE FUNCTION stash.merchant_invalidate_rule();


--
-- Name: other_asset other_asset_wealth_links; Type: TRIGGER; Schema: stash; Owner: -
--

CREATE TRIGGER other_asset_wealth_links BEFORE INSERT OR UPDATE ON stash.other_asset FOR EACH ROW EXECUTE FUNCTION stash.wealth_validate_links();


--
-- Name: payee payee_budget_names; Type: TRIGGER; Schema: stash; Owner: -
--

CREATE TRIGGER payee_budget_names AFTER UPDATE OF name ON stash.payee FOR EACH ROW EXECUTE FUNCTION stash.sync_budget_payee_name();


--
-- Name: property property_wealth_links; Type: TRIGGER; Schema: stash; Owner: -
--

CREATE TRIGGER property_wealth_links BEFORE INSERT OR UPDATE ON stash.property FOR EACH ROW EXECUTE FUNCTION stash.wealth_validate_links();


--
-- Name: redbark_resource redbark_resource_project; Type: TRIGGER; Schema: stash; Owner: -
--

CREATE TRIGGER redbark_resource_project AFTER INSERT OR UPDATE ON stash.redbark_resource FOR EACH ROW EXECUTE FUNCTION stash.redbark_resource_project_trigger();


--
-- Name: user_redbark redbark_user_link_identity; Type: TRIGGER; Schema: stash; Owner: -
--

CREATE TRIGGER redbark_user_link_identity BEFORE UPDATE OF remote_id, "user" ON stash.user_redbark FOR EACH ROW EXECUTE FUNCTION stash.redbark_user_link_trigger();


--
-- Name: user_redbark redbark_user_link_insert; Type: TRIGGER; Schema: stash; Owner: -
--

CREATE TRIGGER redbark_user_link_insert AFTER INSERT ON stash.user_redbark FOR EACH ROW EXECUTE FUNCTION stash.redbark_user_link_trigger();


--
-- Name: rental_income rental_income_links; Type: TRIGGER; Schema: stash; Owner: -
--

CREATE TRIGGER rental_income_links BEFORE INSERT OR UPDATE ON stash.rental_income FOR EACH ROW EXECUTE FUNCTION stash.income_validate_links();


--
-- Name: transaction_annotation transaction_annotation_category_check; Type: TRIGGER; Schema: stash; Owner: -
--

CREATE TRIGGER transaction_annotation_category_check AFTER INSERT OR UPDATE ON stash.transaction_annotation FOR EACH ROW EXECUTE FUNCTION stash.stash_validate_transaction_category();


--
-- Name: transaction_rule transaction_rule_category_check; Type: TRIGGER; Schema: stash; Owner: -
--

CREATE TRIGGER transaction_rule_category_check AFTER INSERT OR UPDATE ON stash.transaction_rule FOR EACH ROW EXECUTE FUNCTION stash.stash_validate_transaction_category();


--
-- Name: asset_valuation valuation_wealth_links; Type: TRIGGER; Schema: stash; Owner: -
--

CREATE TRIGGER valuation_wealth_links BEFORE INSERT OR UPDATE ON stash.asset_valuation FOR EACH ROW EXECUTE FUNCTION stash.wealth_validate_links();


--
-- Name: vehicle vehicle_wealth_links; Type: TRIGGER; Schema: stash; Owner: -
--

CREATE TRIGGER vehicle_wealth_links BEFORE INSERT OR UPDATE ON stash.vehicle FOR EACH ROW EXECUTE FUNCTION stash.wealth_validate_links();


--
-- Name: account Account_userId_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.account
    ADD CONSTRAINT "Account_userId_fkey" FOREIGN KEY ("userId") REFERENCES stash."user"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: authenticator Authenticator_userId_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.authenticator
    ADD CONSTRAINT "Authenticator_userId_fkey" FOREIGN KEY ("userId") REFERENCES stash."user"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: session Session_userId_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.session
    ADD CONSTRAINT "Session_userId_fkey" FOREIGN KEY ("userId") REFERENCES stash."user"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: application_audit application_audit_actor_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.application_audit
    ADD CONSTRAINT application_audit_actor_fkey FOREIGN KEY (actor) REFERENCES stash."user"(id) ON DELETE SET NULL;


--
-- Name: asset_valuation asset_valuation_metal_price_id_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.asset_valuation
    ADD CONSTRAINT asset_valuation_metal_price_id_fkey FOREIGN KEY (metal_price_id) REFERENCES stash.precious_metal_price(id);


--
-- Name: asset_valuation asset_valuation_user_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.asset_valuation
    ADD CONSTRAINT asset_valuation_user_fkey FOREIGN KEY ("user") REFERENCES stash."user"(id) ON DELETE CASCADE;


--
-- Name: budget_allocation budget_allocation_account_id_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.budget_allocation
    ADD CONSTRAINT budget_allocation_account_id_fkey FOREIGN KEY ("user", account_id) REFERENCES stash.redbark_account("user", id) ON DELETE SET NULL (account_id);


--
-- Name: budget_allocation budget_allocation_goal_id_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.budget_allocation
    ADD CONSTRAINT budget_allocation_goal_id_fkey FOREIGN KEY ("user", goal_id) REFERENCES stash.wealth_goal("user", id) ON DELETE SET NULL (goal_id);


--
-- Name: budget_allocation budget_allocation_user_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.budget_allocation
    ADD CONSTRAINT budget_allocation_user_fkey FOREIGN KEY ("user") REFERENCES stash."user"(id) ON DELETE CASCADE;


--
-- Name: budget_assignment budget_assignment_account_id_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.budget_assignment
    ADD CONSTRAINT budget_assignment_account_id_fkey FOREIGN KEY ("user", account_id) REFERENCES stash.redbark_account("user", id) ON DELETE SET NULL (account_id);


--
-- Name: budget_assignment budget_assignment_payee_owner; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.budget_assignment
    ADD CONSTRAINT budget_assignment_payee_owner FOREIGN KEY ("user", payee_id) REFERENCES stash.payee("user", id);


--
-- Name: budget_assignment budget_assignment_user_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.budget_assignment
    ADD CONSTRAINT budget_assignment_user_fkey FOREIGN KEY ("user") REFERENCES stash."user"(id) ON DELETE CASCADE;


--
-- Name: budget_editor_state budget_editor_state_user_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.budget_editor_state
    ADD CONSTRAINT budget_editor_state_user_fkey FOREIGN KEY ("user") REFERENCES stash."user"(id) ON DELETE CASCADE;


--
-- Name: budget_matching_rule budget_matching_rule_user_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.budget_matching_rule
    ADD CONSTRAINT budget_matching_rule_user_fkey FOREIGN KEY ("user") REFERENCES stash."user"(id) ON DELETE CASCADE;


--
-- Name: budget budget_user_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.budget
    ADD CONSTRAINT budget_user_fkey FOREIGN KEY ("user") REFERENCES stash."user"(id) ON DELETE CASCADE;


--
-- Name: dividend dividend_user_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.dividend
    ADD CONSTRAINT dividend_user_fkey FOREIGN KEY ("user") REFERENCES stash."user"(id) ON DELETE CASCADE;


--
-- Name: dividend dividend_user_holding_id_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.dividend
    ADD CONSTRAINT dividend_user_holding_id_fkey FOREIGN KEY ("user", holding_id) REFERENCES stash.holding("user", id);


--
-- Name: employer employer_user_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.employer
    ADD CONSTRAINT employer_user_fkey FOREIGN KEY ("user") REFERENCES stash."user"(id) ON DELETE CASCADE;


--
-- Name: employment employment_employer_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.employment
    ADD CONSTRAINT employment_employer_fkey FOREIGN KEY (employer) REFERENCES stash.employer(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: employment employment_linked_pay_account_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.employment
    ADD CONSTRAINT employment_linked_pay_account_fkey FOREIGN KEY ("user", linked_pay_account) REFERENCES stash.redbark_account("user", id) ON UPDATE CASCADE ON DELETE SET NULL (linked_pay_account);


--
-- Name: employment employment_user_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.employment
    ADD CONSTRAINT employment_user_fkey FOREIGN KEY ("user") REFERENCES stash."user"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: holding holding_user_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.holding
    ADD CONSTRAINT holding_user_fkey FOREIGN KEY ("user") REFERENCES stash."user"(id) ON DELETE CASCADE;


--
-- Name: income_assignment income_assignment_user_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.income_assignment
    ADD CONSTRAINT income_assignment_user_fkey FOREIGN KEY ("user") REFERENCES stash."user"(id) ON DELETE CASCADE;


--
-- Name: income_request income_request_user_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.income_request
    ADD CONSTRAINT income_request_user_fkey FOREIGN KEY ("user") REFERENCES stash."user"(id) ON DELETE CASCADE;


--
-- Name: income_rule income_rule_user_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.income_rule
    ADD CONSTRAINT income_rule_user_fkey FOREIGN KEY ("user") REFERENCES stash."user"(id) ON DELETE CASCADE;


--
-- Name: liability liability_linked_account_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.liability
    ADD CONSTRAINT liability_linked_account_fkey FOREIGN KEY ("user", linked_account) REFERENCES stash.redbark_account("user", id) ON UPDATE CASCADE ON DELETE SET NULL (linked_account);


--
-- Name: liability_observation liability_observation_user_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.liability_observation
    ADD CONSTRAINT liability_observation_user_fkey FOREIGN KEY ("user") REFERENCES stash."user"(id) ON DELETE CASCADE;


--
-- Name: liability_observation liability_observation_user_liability_id_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.liability_observation
    ADD CONSTRAINT liability_observation_user_liability_id_fkey FOREIGN KEY ("user", liability_id) REFERENCES stash.liability("user", id) ON DELETE CASCADE;


--
-- Name: liability_payment liability_payment_user_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.liability_payment
    ADD CONSTRAINT liability_payment_user_fkey FOREIGN KEY ("user") REFERENCES stash."user"(id) ON DELETE CASCADE;


--
-- Name: liability_payment liability_payment_user_liability_id_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.liability_payment
    ADD CONSTRAINT liability_payment_user_liability_id_fkey FOREIGN KEY ("user", liability_id) REFERENCES stash.liability("user", id);


--
-- Name: liability liability_user_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.liability
    ADD CONSTRAINT liability_user_fkey FOREIGN KEY ("user") REFERENCES stash."user"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: merchant_enrichment_job merchant_enrichment_job_merchant_id_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.merchant_enrichment_job
    ADD CONSTRAINT merchant_enrichment_job_merchant_id_fkey FOREIGN KEY (merchant_id) REFERENCES stash.merchant(id) ON DELETE CASCADE;


--
-- Name: merchant_logo merchant_logo_merchant_id_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.merchant_logo
    ADD CONSTRAINT merchant_logo_merchant_id_fkey FOREIGN KEY (merchant_id) REFERENCES stash.merchant(id) ON DELETE CASCADE;


--
-- Name: notification_delivery notification_delivery_device_id_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.notification_delivery
    ADD CONSTRAINT notification_delivery_device_id_fkey FOREIGN KEY ("user", device_id) REFERENCES stash.push_subscription("user", id) ON DELETE SET NULL (device_id);


--
-- Name: notification_delivery notification_delivery_user_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.notification_delivery
    ADD CONSTRAINT notification_delivery_user_fkey FOREIGN KEY ("user") REFERENCES stash."user"(id) ON DELETE CASCADE;


--
-- Name: notification_preference notification_preference_user_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.notification_preference
    ADD CONSTRAINT notification_preference_user_fkey FOREIGN KEY ("user") REFERENCES stash."user"(id) ON DELETE CASCADE;


--
-- Name: other_asset other_asset_metal_price_id_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.other_asset
    ADD CONSTRAINT other_asset_metal_price_id_fkey FOREIGN KEY (metal_price_id) REFERENCES stash.precious_metal_price(id);


--
-- Name: other_asset other_asset_user_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.other_asset
    ADD CONSTRAINT other_asset_user_fkey FOREIGN KEY ("user") REFERENCES stash."user"(id) ON DELETE CASCADE;


--
-- Name: other_asset other_asset_user_linked_liability_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.other_asset
    ADD CONSTRAINT other_asset_user_linked_liability_fkey FOREIGN KEY ("user", linked_liability) REFERENCES stash.liability("user", id);


--
-- Name: payee payee_user_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.payee
    ADD CONSTRAINT payee_user_fkey FOREIGN KEY ("user") REFERENCES stash."user"(id) ON DELETE CASCADE;


--
-- Name: precious_metal_price precious_metal_price_request_id_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.precious_metal_price
    ADD CONSTRAINT precious_metal_price_request_id_fkey FOREIGN KEY (request_id) REFERENCES stash.precious_metal_request(id);


--
-- Name: property property_loan1_linked_liability_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.property
    ADD CONSTRAINT property_loan1_linked_liability_fkey FOREIGN KEY ("user", loan1_linked_liability) REFERENCES stash.liability("user", id) ON UPDATE CASCADE ON DELETE SET NULL (loan1_linked_liability);


--
-- Name: property property_loan2_linked_liability_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.property
    ADD CONSTRAINT property_loan2_linked_liability_fkey FOREIGN KEY ("user", loan2_linked_liability) REFERENCES stash.liability("user", id) ON UPDATE CASCADE ON DELETE SET NULL (loan2_linked_liability);


--
-- Name: property property_loan3_linked_liability_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.property
    ADD CONSTRAINT property_loan3_linked_liability_fkey FOREIGN KEY ("user", loan3_linked_liability) REFERENCES stash.liability("user", id) ON UPDATE CASCADE ON DELETE SET NULL (loan3_linked_liability);


--
-- Name: property property_loan4_linked_liability_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.property
    ADD CONSTRAINT property_loan4_linked_liability_fkey FOREIGN KEY ("user", loan4_linked_liability) REFERENCES stash.liability("user", id) ON UPDATE CASCADE ON DELETE SET NULL (loan4_linked_liability);


--
-- Name: property property_user_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.property
    ADD CONSTRAINT property_user_fkey FOREIGN KEY ("user") REFERENCES stash."user"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: push_subscription push_subscription_user_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.push_subscription
    ADD CONSTRAINT push_subscription_user_fkey FOREIGN KEY ("user") REFERENCES stash."user"(id) ON DELETE CASCADE;


--
-- Name: recurring_decision recurring_decision_budget_id_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.recurring_decision
    ADD CONSTRAINT recurring_decision_budget_id_fkey FOREIGN KEY ("user", budget_id) REFERENCES stash.budget("user", id) ON DELETE SET NULL (budget_id);


--
-- Name: recurring_decision recurring_decision_user_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.recurring_decision
    ADD CONSTRAINT recurring_decision_user_fkey FOREIGN KEY ("user") REFERENCES stash."user"(id) ON DELETE CASCADE;


--
-- Name: redbark_account_details redbark_account_details_user_redbark_id_account_id_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.redbark_account_details
    ADD CONSTRAINT redbark_account_details_user_redbark_id_account_id_fkey FOREIGN KEY (user_redbark_id, account_id) REFERENCES stash.redbark_account(user_redbark_id, id) ON DELETE CASCADE;


--
-- Name: redbark_account_details redbark_account_details_user_redbark_id_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.redbark_account_details
    ADD CONSTRAINT redbark_account_details_user_redbark_id_fkey FOREIGN KEY (user_redbark_id) REFERENCES stash.user_redbark(id) ON DELETE CASCADE;


--
-- Name: redbark_account redbark_account_institution_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.redbark_account
    ADD CONSTRAINT redbark_account_institution_fkey FOREIGN KEY (user_redbark_id, provider, institution_id) REFERENCES stash.redbark_institution(user_redbark_id, provider, id);


--
-- Name: redbark_account redbark_account_owner_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.redbark_account
    ADD CONSTRAINT redbark_account_owner_fkey FOREIGN KEY (user_redbark_id, "user") REFERENCES stash.user_redbark(id, "user") ON DELETE CASCADE;


--
-- Name: redbark_account redbark_account_user_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.redbark_account
    ADD CONSTRAINT redbark_account_user_fkey FOREIGN KEY ("user") REFERENCES stash."user"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: redbark_balance redbark_balance_user_redbark_id_account_id_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.redbark_balance
    ADD CONSTRAINT redbark_balance_user_redbark_id_account_id_fkey FOREIGN KEY (user_redbark_id, account_id) REFERENCES stash.redbark_account(user_redbark_id, id) ON DELETE CASCADE;


--
-- Name: redbark_balance redbark_balance_user_redbark_id_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.redbark_balance
    ADD CONSTRAINT redbark_balance_user_redbark_id_fkey FOREIGN KEY (user_redbark_id) REFERENCES stash.user_redbark(id) ON DELETE CASCADE;


--
-- Name: redbark_category redbark_category_user_redbark_id_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.redbark_category
    ADD CONSTRAINT redbark_category_user_redbark_id_fkey FOREIGN KEY (user_redbark_id) REFERENCES stash.user_redbark(id) ON DELETE CASCADE;


--
-- Name: redbark_category redbark_category_user_redbark_id_parent_id_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.redbark_category
    ADD CONSTRAINT redbark_category_user_redbark_id_parent_id_fkey FOREIGN KEY (user_redbark_id, parent_id) REFERENCES stash.redbark_category(user_redbark_id, id);


--
-- Name: redbark_consumer_task redbark_consumer_task_cycle_id_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.redbark_consumer_task
    ADD CONSTRAINT redbark_consumer_task_cycle_id_fkey FOREIGN KEY (cycle_id) REFERENCES stash.redbark_consumer_cycle(id) ON DELETE CASCADE;


--
-- Name: redbark_holding redbark_holding_user_redbark_id_account_id_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.redbark_holding
    ADD CONSTRAINT redbark_holding_user_redbark_id_account_id_fkey FOREIGN KEY (user_redbark_id, account_id) REFERENCES stash.redbark_account(user_redbark_id, id) ON DELETE CASCADE;


--
-- Name: redbark_holding redbark_holding_user_redbark_id_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.redbark_holding
    ADD CONSTRAINT redbark_holding_user_redbark_id_fkey FOREIGN KEY (user_redbark_id) REFERENCES stash.user_redbark(id) ON DELETE CASCADE;


--
-- Name: redbark_institution redbark_institution_user_redbark_id_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.redbark_institution
    ADD CONSTRAINT redbark_institution_user_redbark_id_fkey FOREIGN KEY (user_redbark_id) REFERENCES stash.user_redbark(id) ON DELETE CASCADE;


--
-- Name: redbark_trade redbark_trade_user_redbark_id_account_id_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.redbark_trade
    ADD CONSTRAINT redbark_trade_user_redbark_id_account_id_fkey FOREIGN KEY (user_redbark_id, account_id) REFERENCES stash.redbark_account(user_redbark_id, id) ON DELETE CASCADE;


--
-- Name: redbark_trade redbark_trade_user_redbark_id_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.redbark_trade
    ADD CONSTRAINT redbark_trade_user_redbark_id_fkey FOREIGN KEY (user_redbark_id) REFERENCES stash.user_redbark(id) ON DELETE CASCADE;


--
-- Name: redbark_transaction redbark_transaction_merchant_id_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.redbark_transaction
    ADD CONSTRAINT redbark_transaction_merchant_id_fkey FOREIGN KEY (merchant_id) REFERENCES stash.merchant(id);


--
-- Name: redbark_transaction redbark_transaction_user_redbark_id_account_id_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.redbark_transaction
    ADD CONSTRAINT redbark_transaction_user_redbark_id_account_id_fkey FOREIGN KEY (user_redbark_id, account_id) REFERENCES stash.redbark_account(user_redbark_id, id) ON DELETE CASCADE;


--
-- Name: redbark_transaction redbark_transaction_user_redbark_id_category_id_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.redbark_transaction
    ADD CONSTRAINT redbark_transaction_user_redbark_id_category_id_fkey FOREIGN KEY (user_redbark_id, category_id) REFERENCES stash.redbark_category(user_redbark_id, id);


--
-- Name: redbark_transaction redbark_transaction_user_redbark_id_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.redbark_transaction
    ADD CONSTRAINT redbark_transaction_user_redbark_id_fkey FOREIGN KEY (user_redbark_id) REFERENCES stash.user_redbark(id) ON DELETE CASCADE;


--
-- Name: rental_income rental_income_linked_account_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.rental_income
    ADD CONSTRAINT rental_income_linked_account_fkey FOREIGN KEY ("user", linked_account) REFERENCES stash.redbark_account("user", id);


--
-- Name: rental_income rental_income_property_id_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.rental_income
    ADD CONSTRAINT rental_income_property_id_fkey FOREIGN KEY ("user", property_id) REFERENCES stash.property("user", id);


--
-- Name: rental_income rental_income_user_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.rental_income
    ADD CONSTRAINT rental_income_user_fkey FOREIGN KEY ("user") REFERENCES stash."user"(id) ON DELETE CASCADE;


--
-- Name: stripe_attempt stripe_attempt_user_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.stripe_attempt
    ADD CONSTRAINT stripe_attempt_user_fkey FOREIGN KEY ("user") REFERENCES stash."user"(id) ON DELETE CASCADE;


--
-- Name: stripe_connection stripe_connection_user_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.stripe_connection
    ADD CONSTRAINT stripe_connection_user_fkey FOREIGN KEY ("user") REFERENCES stash."user"(id) ON DELETE CASCADE;


--
-- Name: stripe_transaction stripe_transaction_user_connection_id_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.stripe_transaction
    ADD CONSTRAINT stripe_transaction_user_connection_id_fkey FOREIGN KEY ("user", connection_id) REFERENCES stash.stripe_connection("user", id) ON DELETE CASCADE;


--
-- Name: stripe_transaction stripe_transaction_user_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.stripe_transaction
    ADD CONSTRAINT stripe_transaction_user_fkey FOREIGN KEY ("user") REFERENCES stash."user"(id) ON DELETE CASCADE;


--
-- Name: super_account super_account_user_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.super_account
    ADD CONSTRAINT super_account_user_fkey FOREIGN KEY ("user") REFERENCES stash."user"(id) ON DELETE CASCADE;


--
-- Name: super_contribution super_contribution_user_account_id_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.super_contribution
    ADD CONSTRAINT super_contribution_user_account_id_fkey FOREIGN KEY ("user", account_id) REFERENCES stash.super_account("user", id);


--
-- Name: super_contribution super_contribution_user_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.super_contribution
    ADD CONSTRAINT super_contribution_user_fkey FOREIGN KEY ("user") REFERENCES stash."user"(id) ON DELETE CASCADE;


--
-- Name: trade trade_user_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.trade
    ADD CONSTRAINT trade_user_fkey FOREIGN KEY ("user") REFERENCES stash."user"(id) ON DELETE CASCADE;


--
-- Name: trade trade_user_holding_id_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.trade
    ADD CONSTRAINT trade_user_holding_id_fkey FOREIGN KEY ("user", holding_id) REFERENCES stash.holding("user", id);


--
-- Name: transaction_annotation transaction_annotation_budget_id_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.transaction_annotation
    ADD CONSTRAINT transaction_annotation_budget_id_fkey FOREIGN KEY (budget_id) REFERENCES stash.budget(id) ON DELETE SET NULL;


--
-- Name: transaction_annotation transaction_annotation_owner_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.transaction_annotation
    ADD CONSTRAINT transaction_annotation_owner_fkey FOREIGN KEY ("user", user_redbark_id) REFERENCES stash.user_redbark("user", id) ON DELETE CASCADE;


--
-- Name: transaction_annotation transaction_annotation_transaction_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.transaction_annotation
    ADD CONSTRAINT transaction_annotation_transaction_fkey FOREIGN KEY (user_redbark_id, account_id, transaction_id) REFERENCES stash.redbark_transaction(user_redbark_id, account_id, id) ON DELETE CASCADE;


--
-- Name: transaction_annotation transaction_annotation_user_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.transaction_annotation
    ADD CONSTRAINT transaction_annotation_user_fkey FOREIGN KEY ("user") REFERENCES stash."user"(id) ON DELETE CASCADE;


--
-- Name: transaction_rule transaction_rule_user_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.transaction_rule
    ADD CONSTRAINT transaction_rule_user_fkey FOREIGN KEY ("user") REFERENCES stash."user"(id) ON DELETE CASCADE;


--
-- Name: user_preferences user_preferences_user_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.user_preferences
    ADD CONSTRAINT user_preferences_user_fkey FOREIGN KEY ("user") REFERENCES stash."user"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: user_redbark user_redbark_user_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.user_redbark
    ADD CONSTRAINT user_redbark_user_fkey FOREIGN KEY ("user") REFERENCES stash."user"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: user_role user_role_user_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.user_role
    ADD CONSTRAINT user_role_user_fkey FOREIGN KEY ("user") REFERENCES stash."user"(id) ON DELETE CASCADE;


--
-- Name: vehicle vehicle_insurance_linked_budget_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.vehicle
    ADD CONSTRAINT vehicle_insurance_linked_budget_fkey FOREIGN KEY ("user", insurance_linked_budget) REFERENCES stash.budget("user", id) ON DELETE SET NULL (insurance_linked_budget);


--
-- Name: vehicle vehicle_loan_linked_liability_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.vehicle
    ADD CONSTRAINT vehicle_loan_linked_liability_fkey FOREIGN KEY ("user", loan_linked_liability) REFERENCES stash.liability("user", id) ON UPDATE CASCADE ON DELETE SET NULL (loan_linked_liability);


--
-- Name: vehicle vehicle_registration_linked_budget_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.vehicle
    ADD CONSTRAINT vehicle_registration_linked_budget_fkey FOREIGN KEY ("user", registration_linked_budget) REFERENCES stash.budget("user", id) ON DELETE SET NULL (registration_linked_budget);


--
-- Name: vehicle vehicle_servicing_linked_budget_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.vehicle
    ADD CONSTRAINT vehicle_servicing_linked_budget_fkey FOREIGN KEY ("user", servicing_linked_budget) REFERENCES stash.budget("user", id) ON DELETE SET NULL (servicing_linked_budget);


--
-- Name: vehicle vehicle_user_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.vehicle
    ADD CONSTRAINT vehicle_user_fkey FOREIGN KEY ("user") REFERENCES stash."user"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: wealth_goal wealth_goal_user_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.wealth_goal
    ADD CONSTRAINT wealth_goal_user_fkey FOREIGN KEY ("user") REFERENCES stash."user"(id) ON DELETE CASCADE;


--
-- Name: wealth_planning wealth_planning_user_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.wealth_planning
    ADD CONSTRAINT wealth_planning_user_fkey FOREIGN KEY ("user") REFERENCES stash."user"(id) ON DELETE CASCADE;


--
-- Name: wealth_request wealth_request_user_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.wealth_request
    ADD CONSTRAINT wealth_request_user_fkey FOREIGN KEY ("user") REFERENCES stash."user"(id) ON DELETE CASCADE;


--
-- Name: wealth_snapshot_job wealth_snapshot_job_user_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.wealth_snapshot_job
    ADD CONSTRAINT wealth_snapshot_job_user_fkey FOREIGN KEY ("user") REFERENCES stash."user"(id) ON DELETE CASCADE;


--
-- Name: wealth_snapshot wealth_snapshot_user_fkey; Type: FK CONSTRAINT; Schema: stash; Owner: -
--

ALTER TABLE ONLY stash.wealth_snapshot
    ADD CONSTRAINT wealth_snapshot_user_fkey FOREIGN KEY ("user") REFERENCES stash."user"(id) ON DELETE CASCADE;


--
-- Name: account; Type: ROW SECURITY; Schema: stash; Owner: -
--

ALTER TABLE stash.account ENABLE ROW LEVEL SECURITY;

--
-- Name: application_audit; Type: ROW SECURITY; Schema: stash; Owner: -
--

ALTER TABLE stash.application_audit ENABLE ROW LEVEL SECURITY;

--
-- Name: application_settings; Type: ROW SECURITY; Schema: stash; Owner: -
--

ALTER TABLE stash.application_settings ENABLE ROW LEVEL SECURITY;

--
-- Name: asset_valuation; Type: ROW SECURITY; Schema: stash; Owner: -
--

ALTER TABLE stash.asset_valuation ENABLE ROW LEVEL SECURITY;

--
-- Name: authenticator; Type: ROW SECURITY; Schema: stash; Owner: -
--

ALTER TABLE stash.authenticator ENABLE ROW LEVEL SECURITY;

--
-- Name: budget; Type: ROW SECURITY; Schema: stash; Owner: -
--

ALTER TABLE stash.budget ENABLE ROW LEVEL SECURITY;

--
-- Name: budget_allocation; Type: ROW SECURITY; Schema: stash; Owner: -
--

ALTER TABLE stash.budget_allocation ENABLE ROW LEVEL SECURITY;

--
-- Name: budget_assignment; Type: ROW SECURITY; Schema: stash; Owner: -
--

ALTER TABLE stash.budget_assignment ENABLE ROW LEVEL SECURITY;

--
-- Name: budget_editor_state; Type: ROW SECURITY; Schema: stash; Owner: -
--

ALTER TABLE stash.budget_editor_state ENABLE ROW LEVEL SECURITY;

--
-- Name: budget_matching_rule; Type: ROW SECURITY; Schema: stash; Owner: -
--

ALTER TABLE stash.budget_matching_rule ENABLE ROW LEVEL SECURITY;

--
-- Name: dividend; Type: ROW SECURITY; Schema: stash; Owner: -
--

ALTER TABLE stash.dividend ENABLE ROW LEVEL SECURITY;

--
-- Name: employer; Type: ROW SECURITY; Schema: stash; Owner: -
--

ALTER TABLE stash.employer ENABLE ROW LEVEL SECURITY;

--
-- Name: employment; Type: ROW SECURITY; Schema: stash; Owner: -
--

ALTER TABLE stash.employment ENABLE ROW LEVEL SECURITY;

--
-- Name: holding; Type: ROW SECURITY; Schema: stash; Owner: -
--

ALTER TABLE stash.holding ENABLE ROW LEVEL SECURITY;

--
-- Name: income_assignment; Type: ROW SECURITY; Schema: stash; Owner: -
--

ALTER TABLE stash.income_assignment ENABLE ROW LEVEL SECURITY;

--
-- Name: income_request; Type: ROW SECURITY; Schema: stash; Owner: -
--

ALTER TABLE stash.income_request ENABLE ROW LEVEL SECURITY;

--
-- Name: income_rule; Type: ROW SECURITY; Schema: stash; Owner: -
--

ALTER TABLE stash.income_rule ENABLE ROW LEVEL SECURITY;

--
-- Name: instance_settings; Type: ROW SECURITY; Schema: stash; Owner: -
--

ALTER TABLE stash.instance_settings ENABLE ROW LEVEL SECURITY;

--
-- Name: liability; Type: ROW SECURITY; Schema: stash; Owner: -
--

ALTER TABLE stash.liability ENABLE ROW LEVEL SECURITY;

--
-- Name: liability_observation; Type: ROW SECURITY; Schema: stash; Owner: -
--

ALTER TABLE stash.liability_observation ENABLE ROW LEVEL SECURITY;

--
-- Name: liability_payment; Type: ROW SECURITY; Schema: stash; Owner: -
--

ALTER TABLE stash.liability_payment ENABLE ROW LEVEL SECURITY;

--
-- Name: merchant; Type: ROW SECURITY; Schema: stash; Owner: -
--

ALTER TABLE stash.merchant ENABLE ROW LEVEL SECURITY;

--
-- Name: merchant_enrichment_job; Type: ROW SECURITY; Schema: stash; Owner: -
--

ALTER TABLE stash.merchant_enrichment_job ENABLE ROW LEVEL SECURITY;

--
-- Name: merchant_logo; Type: ROW SECURITY; Schema: stash; Owner: -
--

ALTER TABLE stash.merchant_logo ENABLE ROW LEVEL SECURITY;

--
-- Name: merchant_provider_usage; Type: ROW SECURITY; Schema: stash; Owner: -
--

ALTER TABLE stash.merchant_provider_usage ENABLE ROW LEVEL SECURITY;

--
-- Name: notification_delivery; Type: ROW SECURITY; Schema: stash; Owner: -
--

ALTER TABLE stash.notification_delivery ENABLE ROW LEVEL SECURITY;

--
-- Name: notification_job; Type: ROW SECURITY; Schema: stash; Owner: -
--

ALTER TABLE stash.notification_job ENABLE ROW LEVEL SECURITY;

--
-- Name: notification_preference; Type: ROW SECURITY; Schema: stash; Owner: -
--

ALTER TABLE stash.notification_preference ENABLE ROW LEVEL SECURITY;

--
-- Name: other_asset; Type: ROW SECURITY; Schema: stash; Owner: -
--

ALTER TABLE stash.other_asset ENABLE ROW LEVEL SECURITY;

--
-- Name: payee; Type: ROW SECURITY; Schema: stash; Owner: -
--

ALTER TABLE stash.payee ENABLE ROW LEVEL SECURITY;

--
-- Name: precious_metal_price; Type: ROW SECURITY; Schema: stash; Owner: -
--

ALTER TABLE stash.precious_metal_price ENABLE ROW LEVEL SECURITY;

--
-- Name: precious_metal_request; Type: ROW SECURITY; Schema: stash; Owner: -
--

ALTER TABLE stash.precious_metal_request ENABLE ROW LEVEL SECURITY;

--
-- Name: property; Type: ROW SECURITY; Schema: stash; Owner: -
--

ALTER TABLE stash.property ENABLE ROW LEVEL SECURITY;

--
-- Name: push_subscription; Type: ROW SECURITY; Schema: stash; Owner: -
--

ALTER TABLE stash.push_subscription ENABLE ROW LEVEL SECURITY;

--
-- Name: recurring_decision; Type: ROW SECURITY; Schema: stash; Owner: -
--

ALTER TABLE stash.recurring_decision ENABLE ROW LEVEL SECURITY;

--
-- Name: redbark_account; Type: ROW SECURITY; Schema: stash; Owner: -
--

ALTER TABLE stash.redbark_account ENABLE ROW LEVEL SECURITY;

--
-- Name: redbark_account_details; Type: ROW SECURITY; Schema: stash; Owner: -
--

ALTER TABLE stash.redbark_account_details ENABLE ROW LEVEL SECURITY;

--
-- Name: redbark_balance; Type: ROW SECURITY; Schema: stash; Owner: -
--

ALTER TABLE stash.redbark_balance ENABLE ROW LEVEL SECURITY;

--
-- Name: redbark_category; Type: ROW SECURITY; Schema: stash; Owner: -
--

ALTER TABLE stash.redbark_category ENABLE ROW LEVEL SECURITY;

--
-- Name: redbark_consumer_cycle; Type: ROW SECURITY; Schema: stash; Owner: -
--

ALTER TABLE stash.redbark_consumer_cycle ENABLE ROW LEVEL SECURITY;

--
-- Name: redbark_consumer_lease; Type: ROW SECURITY; Schema: stash; Owner: -
--

ALTER TABLE stash.redbark_consumer_lease ENABLE ROW LEVEL SECURITY;

--
-- Name: redbark_consumer_task; Type: ROW SECURITY; Schema: stash; Owner: -
--

ALTER TABLE stash.redbark_consumer_task ENABLE ROW LEVEL SECURITY;

--
-- Name: redbark_holding; Type: ROW SECURITY; Schema: stash; Owner: -
--

ALTER TABLE stash.redbark_holding ENABLE ROW LEVEL SECURITY;

--
-- Name: redbark_institution; Type: ROW SECURITY; Schema: stash; Owner: -
--

ALTER TABLE stash.redbark_institution ENABLE ROW LEVEL SECURITY;

--
-- Name: redbark_resource; Type: ROW SECURITY; Schema: stash; Owner: -
--

ALTER TABLE stash.redbark_resource ENABLE ROW LEVEL SECURITY;

--
-- Name: redbark_trade; Type: ROW SECURITY; Schema: stash; Owner: -
--

ALTER TABLE stash.redbark_trade ENABLE ROW LEVEL SECURITY;

--
-- Name: redbark_transaction; Type: ROW SECURITY; Schema: stash; Owner: -
--

ALTER TABLE stash.redbark_transaction ENABLE ROW LEVEL SECURITY;

--
-- Name: rental_income; Type: ROW SECURITY; Schema: stash; Owner: -
--

ALTER TABLE stash.rental_income ENABLE ROW LEVEL SECURITY;

--
-- Name: session; Type: ROW SECURITY; Schema: stash; Owner: -
--

ALTER TABLE stash.session ENABLE ROW LEVEL SECURITY;

--
-- Name: stripe_attempt; Type: ROW SECURITY; Schema: stash; Owner: -
--

ALTER TABLE stash.stripe_attempt ENABLE ROW LEVEL SECURITY;

--
-- Name: stripe_connection; Type: ROW SECURITY; Schema: stash; Owner: -
--

ALTER TABLE stash.stripe_connection ENABLE ROW LEVEL SECURITY;

--
-- Name: stripe_transaction; Type: ROW SECURITY; Schema: stash; Owner: -
--

ALTER TABLE stash.stripe_transaction ENABLE ROW LEVEL SECURITY;

--
-- Name: super_account; Type: ROW SECURITY; Schema: stash; Owner: -
--

ALTER TABLE stash.super_account ENABLE ROW LEVEL SECURITY;

--
-- Name: super_contribution; Type: ROW SECURITY; Schema: stash; Owner: -
--

ALTER TABLE stash.super_contribution ENABLE ROW LEVEL SECURITY;

--
-- Name: trade; Type: ROW SECURITY; Schema: stash; Owner: -
--

ALTER TABLE stash.trade ENABLE ROW LEVEL SECURITY;

--
-- Name: transaction_annotation; Type: ROW SECURITY; Schema: stash; Owner: -
--

ALTER TABLE stash.transaction_annotation ENABLE ROW LEVEL SECURITY;

--
-- Name: transaction_category; Type: ROW SECURITY; Schema: stash; Owner: -
--

ALTER TABLE stash.transaction_category ENABLE ROW LEVEL SECURITY;

--
-- Name: transaction_category transaction_category_read; Type: POLICY; Schema: stash; Owner: -
--



--
-- Name: transaction_rule; Type: ROW SECURITY; Schema: stash; Owner: -
--

ALTER TABLE stash.transaction_rule ENABLE ROW LEVEL SECURITY;

--
-- Name: user; Type: ROW SECURITY; Schema: stash; Owner: -
--

ALTER TABLE stash."user" ENABLE ROW LEVEL SECURITY;

--
-- Name: user_preferences; Type: ROW SECURITY; Schema: stash; Owner: -
--

ALTER TABLE stash.user_preferences ENABLE ROW LEVEL SECURITY;

--
-- Name: user_redbark; Type: ROW SECURITY; Schema: stash; Owner: -
--

ALTER TABLE stash.user_redbark ENABLE ROW LEVEL SECURITY;

--
-- Name: user_role; Type: ROW SECURITY; Schema: stash; Owner: -
--

ALTER TABLE stash.user_role ENABLE ROW LEVEL SECURITY;

--
-- Name: vehicle; Type: ROW SECURITY; Schema: stash; Owner: -
--

ALTER TABLE stash.vehicle ENABLE ROW LEVEL SECURITY;

--
-- Name: verification_token; Type: ROW SECURITY; Schema: stash; Owner: -
--

ALTER TABLE stash.verification_token ENABLE ROW LEVEL SECURITY;

--
-- Name: wealth_goal; Type: ROW SECURITY; Schema: stash; Owner: -
--

ALTER TABLE stash.wealth_goal ENABLE ROW LEVEL SECURITY;

--
-- Name: wealth_planning; Type: ROW SECURITY; Schema: stash; Owner: -
--

ALTER TABLE stash.wealth_planning ENABLE ROW LEVEL SECURITY;

--
-- Name: wealth_request; Type: ROW SECURITY; Schema: stash; Owner: -
--

ALTER TABLE stash.wealth_request ENABLE ROW LEVEL SECURITY;

--
-- Name: wealth_snapshot; Type: ROW SECURITY; Schema: stash; Owner: -
--

ALTER TABLE stash.wealth_snapshot ENABLE ROW LEVEL SECURITY;

--
-- Name: wealth_snapshot_job; Type: ROW SECURITY; Schema: stash; Owner: -
--

ALTER TABLE stash.wealth_snapshot_job ENABLE ROW LEVEL SECURITY;

--
-- PostgreSQL database dump complete
--


