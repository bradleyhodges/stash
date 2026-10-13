set local lock_timeout = '5s';
set local statement_timeout = '30s';

alter table public.liability
    add column end_date date,
    add column repayment_type text check (repayment_type in ('PRINCIPAL_AND_INTEREST','INTEREST_ONLY')),
    add column rate_type text check (rate_type in ('FIXED','VARIABLE')),
    add column synced_fields text[] not null default '{}' check (synced_fields <@ array['interestRate','startBalance','startDate','endDate','minimumPayment','repaymentType','rateType']::text[]);

create table public.liability_observation (
    id text primary key default public.generate_ulid(),
    "user" text not null references public."User"(id) on delete cascade,
    liability_id text not null,
    currency public.wealth_currency not null,
    date date not null,
    observed_at timestamptz not null,
    balance numeric check (balance >= 0 and balance < 'Infinity'::numeric),
    interest_rate numeric check (interest_rate between 0 and 100),
    source text not null check (source in ('bank-balance','bank-rate','manual','payment')),
    check (balance is not null or interest_rate is not null),
    foreign key ("user",liability_id) references public.liability("user",id) on delete cascade,
    unique(liability_id,source,currency,date)
);
create index liability_observation_owner_date on public.liability_observation("user",date,id);
alter table public.liability_observation enable row level security;
revoke all on public.liability_observation from public,anon,authenticated;
grant all on public.liability_observation to service_role;
comment on table public.liability_observation is 'Observed balances and effective rates, with source observation dates. Existing bank caches cannot reconstruct older history.';

-- Provider JSON is untrusted. Invalid individual terms must never break ingestion or overwrite saved values.
create function public.loan_term_decimal(value text, maximum numeric) returns numeric
language plpgsql immutable security invoker set search_path=pg_catalog as $$
declare parsed numeric;
begin
    if value is null or length(value)>40 or value !~ '^[0-9]+(\.[0-9]+)?$' then return null; end if;
    parsed := value::numeric;
    if parsed > maximum then return null; end if;
    return parsed;
exception when numeric_value_out_of_range then return null;
end $$;

create function public.loan_term_date(value text) returns date
language plpgsql immutable security invoker set search_path=pg_catalog as $$
begin
    if value is null or value !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then return null; end if;
    return value::date;
exception when invalid_datetime_format or datetime_field_overflow then return null;
end $$;

create function public.valid_bank_loan_terms(payload jsonb) returns jsonb
language plpgsql immutable security invoker set search_path=pg_catalog as $$
declare
    loan jsonb := payload->'loan_details';
    rate numeric := public.loan_term_decimal(payload->>'lending_rate',1);
    minimum numeric := public.loan_term_decimal(loan->>'min_instalment_amount',1000000000000);
    original numeric := public.loan_term_decimal(loan->>'original_loan_amount',1000000000000);
    frequency text;
    rate_type text;
    started date := public.loan_term_date(loan->>'original_start_date');
    ended date := public.loan_term_date(loan->>'loan_end_date');
    rates jsonb := case when jsonb_typeof(payload->'lending_rates')='array' then payload->'lending_rates' else '[]'::jsonb end;
begin
    frequency := case loan->>'repayment_frequency' when 'P1W' then 'week' when 'P2W' then 'fortnight' when 'P1M' then 'month' when 'P3M' then 'quarter' when 'P1Y' then 'year' end;
    if minimum <> round(minimum,2) then minimum := null; end if;
    if original <> round(original,2) then original := null; end if;
    if minimum is null or frequency is null then minimum := null; frequency := null; end if;
    if ended < started then ended := null; end if;
    select entry->>'rate_type' into rate_type from jsonb_array_elements(rates) entry
    where public.loan_term_decimal(entry->>'rate',1)=rate or jsonb_array_length(rates)=1
    order by (public.loan_term_decimal(entry->>'rate',1)=rate) desc nulls last limit 1;
    return jsonb_strip_nulls(jsonb_build_object(
        'interestRate',round(rate*100,8), 'startBalance',original, 'startDate',started, 'endDate',ended,
        'minimumPayment',minimum,'frequency',frequency,
        'repaymentType',case when loan->>'repayment_type' in ('PRINCIPAL_AND_INTEREST','INTEREST_ONLY') then loan->>'repayment_type' end,
        'rateType',case when rate_type in ('FIXED','VARIABLE') then rate_type end
    ));
end $$;

/** Capture only source timestamps: a cached bank record is never relabelled as today's observation. */
create function public.capture_liability_bank_observations(loan_id text) returns void
language plpgsql security invoker set search_path=pg_catalog as $$
begin
    insert into public.liability_observation("user",liability_id,currency,date,observed_at,balance,source)
    select l."user",l.id,l.currency,(b.observed_at at time zone 'Australia/Perth')::date,b.observed_at,
        greatest(-public.wealth_bank_major(b.current_amount,upper(coalesce(b.currency,a.currency))),0),'bank-balance'
    from public.liability l join public.redbark_account a on a.id=l.linked_account and a."user"=l."user" and a.deleted_at is null
    join public.user_redbark u on u.id=a.user_redbark_id and u."user"=l."user"
    join public.redbark_balance b on b.account_id=a.id and b.user_redbark_id=u.id and b.deleted_at is null
    where l.id=loan_id and l.deleted_at is null and l.balance_source='bank'
      and upper(coalesce(b.currency,a.currency))=l.currency
      and public.wealth_bank_major(b.current_amount,upper(coalesce(b.currency,a.currency))) is not null
    on conflict(liability_id,source,currency,date) do update set balance=excluded.balance,observed_at=excluded.observed_at where excluded.observed_at >= liability_observation.observed_at;
    insert into public.liability_observation("user",liability_id,currency,date,observed_at,interest_rate,source)
    select l."user",l.id,l.currency,(d.observed_at at time zone 'Australia/Perth')::date,d.observed_at,
        (public.valid_bank_loan_terms(d.payload)->>'interestRate')::numeric,'bank-rate'
    from public.liability l join public.redbark_account a on a.id=l.linked_account and a."user"=l."user" and a.deleted_at is null
    join public.user_redbark u on u.id=a.user_redbark_id and u."user"=l."user"
    join public.redbark_account_details d on d.account_id=a.id and d.user_redbark_id=u.id and d.deleted_at is null
    left join public.redbark_balance b on b.account_id=a.id and b.user_redbark_id=u.id and b.deleted_at is null
    where l.id=loan_id and l.deleted_at is null and 'interestRate'=any(l.synced_fields)
      and upper(coalesce(b.currency,a.currency))=l.currency
      and public.valid_bank_loan_terms(d.payload) ? 'interestRate'
    on conflict(liability_id,source,currency,date) do update set interest_rate=excluded.interest_rate,observed_at=excluded.observed_at where excluded.observed_at >= liability_observation.observed_at;
end $$;

create function public.capture_liability_bank_change() returns trigger
language plpgsql security invoker set search_path=pg_catalog as $$
declare loan public.liability; terms jsonb; started date; ended date;
begin
    if new.deleted_at is not null then return new; end if;
    for loan in select l.* from public.liability l
        join public.redbark_account a on a.id=l.linked_account and a."user"=l."user" and a.deleted_at is null
        join public.user_redbark u on u.id=a.user_redbark_id and u."user"=l."user"
        left join public.redbark_balance b on b.account_id=a.id and b.user_redbark_id=u.id and b.deleted_at is null
        where a.id=new.account_id and u.id=new.user_redbark_id and l.deleted_at is null
          and upper(coalesce(b.currency,a.currency))=l.currency
        for update of l
    loop
        if tg_table_name='redbark_account_details' then
            terms := public.valid_bank_loan_terms(new.payload);
            started := case when 'startDate'=any(loan.synced_fields) then coalesce((terms->>'startDate')::date,loan.start_date) else loan.start_date end;
            ended := case when 'endDate'=any(loan.synced_fields) then coalesce((terms->>'endDate')::date,loan.end_date) else loan.end_date end;
            if ended < started then started := loan.start_date; ended := loan.end_date; end if;
            update public.liability set
                wealth_interest_rate=case when 'interestRate'=any(synced_fields) then coalesce((terms->>'interestRate')::numeric,wealth_interest_rate) else wealth_interest_rate end,
                wealth_start_balance=case when 'startBalance'=any(synced_fields) then coalesce((terms->>'startBalance')::numeric,wealth_start_balance) else wealth_start_balance end,
                wealth_minimum_payment=case when 'minimumPayment'=any(synced_fields) then coalesce((terms->>'minimumPayment')::numeric,wealth_minimum_payment) else wealth_minimum_payment end,
                wealth_frequency=case when 'minimumPayment'=any(synced_fields) then coalesce(terms->>'frequency',wealth_frequency) else wealth_frequency end,
                repayment_type=case when 'repaymentType'=any(synced_fields) then coalesce(terms->>'repaymentType',repayment_type) else repayment_type end,
                rate_type=case when 'rateType'=any(synced_fields) then coalesce(terms->>'rateType',rate_type) else rate_type end,
                start_date=started,end_date=ended
            where id=loan.id;
        end if;
        perform public.capture_liability_bank_observations(loan.id);
    end loop;
    return new;
end $$;

create trigger liability_bank_balance_observation after insert or update of payload,observed_at,deleted_at on public.redbark_balance
for each row execute function public.capture_liability_bank_change();
create trigger liability_bank_terms_observation after insert or update of payload,observed_at,deleted_at on public.redbark_account_details
for each row execute function public.capture_liability_bank_change();

revoke all on function public.loan_term_decimal(text,numeric),public.loan_term_date(text),public.valid_bank_loan_terms(jsonb),public.capture_liability_bank_observations(text),public.capture_liability_bank_change() from public,anon,authenticated;
grant execute on function public.loan_term_decimal(text,numeric),public.loan_term_date(text),public.valid_bank_loan_terms(jsonb),public.capture_liability_bank_observations(text),public.capture_liability_bank_change() to service_role;

-- Latest cached bank balances are the only historical source available at migration time.
-- Fill newly available metadata only. Existing numeric choices and manually dated loans keep their settings.
with available as (
    select l.id,public.valid_bank_loan_terms(d.payload) as terms
    from public.liability l
    join public.redbark_account a on a.id=l.linked_account and a."user"=l."user" and a.deleted_at is null
    join public.user_redbark u on u.id=a.user_redbark_id and u."user"=l."user"
    join public.redbark_account_details d on d.account_id=a.id and d.user_redbark_id=u.id and d.deleted_at is null
    left join public.redbark_balance b on b.account_id=a.id and b.user_redbark_id=u.id and b.deleted_at is null
    where l.deleted_at is null and upper(coalesce(b.currency,a.currency))=l.currency
), compatible as (
    select a.id,a.terms - case when (a.terms->>'endDate')::date < coalesce(l.start_date,(a.terms->>'startDate')::date) then 'endDate' else '' end as terms
    from available a join public.liability l on l.id=a.id
)
update public.liability l set
    start_date=coalesce(l.start_date,(c.terms->>'startDate')::date),
    end_date=(c.terms->>'endDate')::date,
    repayment_type=c.terms->>'repaymentType',
    rate_type=c.terms->>'rateType',
    synced_fields=array_remove(array[
        case when l.start_date is null and c.terms ? 'startDate' then 'startDate' end,
        case when c.terms ? 'endDate' then 'endDate' end,
        case when c.terms ? 'repaymentType' then 'repaymentType' end,
        case when c.terms ? 'rateType' then 'rateType' end
    ],null)
from compatible c where l.id=c.id;

select public.capture_liability_bank_observations(id) from public.liability where deleted_at is null and linked_account is not null;
