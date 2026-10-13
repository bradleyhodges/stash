alter table public.wealth_snapshot
    add column net_worth numeric generated always as (assets + super - liabilities) stored,
    add column capture_kind text not null default 'manual',
    add column details jsonb,
    add constraint wealth_snapshot_capture_kind check (capture_kind in ('manual','daily','monthly')),
    add constraint wealth_snapshot_monthly_details check (
        (capture_kind <> 'monthly' and details is null)
        or (capture_kind = 'monthly' and extract(day from date) = 1 and details is not null
            and details @> '{"version":1}'::jsonb
            and jsonb_typeof(details->'assets') = 'array'
            and jsonb_typeof(details->'accounts') = 'array'
            and jsonb_typeof(details->'holdings') = 'array'
            and jsonb_typeof(details->'superAccounts') = 'array'
            and jsonb_typeof(details->'liabilities') = 'array'
            and details ?& array['assets','accounts','holdings','superAccounts','liabilities'])
    );

comment on column public.wealth_snapshot.details is
    'Versioned portfolio breakdown captured on the first reporting day of the month. Excludes budgets and provider payloads.';
comment on column public.wealth_snapshot.net_worth is
    'Assets excluding superannuation, plus superannuation, less liabilities; same reporting currency as the snapshot.';
comment on column public.wealth_snapshot.capture_kind is
    'Legacy rows remain manual because their capture provenance cannot be reliably inferred.';

create index wealth_snapshot_monthly_owner_date on public.wealth_snapshot("user",date desc,currency)
    where capture_kind = 'monthly';
