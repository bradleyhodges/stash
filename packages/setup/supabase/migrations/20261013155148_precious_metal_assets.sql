create table public.instance_settings (
    singleton boolean primary key default true check (singleton),
    currency public.wealth_currency not null default 'AUD',
    updated_at timestamptz not null default now()
);
insert into public.instance_settings(singleton,currency) values(true,'AUD');

create table public.precious_metal_request (
    id uuid primary key default gen_random_uuid(),
    price_date date not null,
    metal text not null check (metal in ('XAU','XAG','XPT')),
    currency public.wealth_currency not null,
    started_at timestamptz not null default now(),
    completed_at timestamptz,
    status text not null default 'pending' check (status in ('pending','complete','failed')),
    error_code text check (length(error_code) <= 80),
    unique(price_date,metal)
);
create index precious_metal_request_month on public.precious_metal_request(started_at);

create table public.precious_metal_price (
    id uuid primary key default gen_random_uuid(),
    request_id uuid not null unique references public.precious_metal_request(id),
    provider text not null default 'goldapi' check(provider='goldapi'),
    metal text not null check (metal in ('XAU','XAG','XPT')),
    currency public.wealth_currency not null,
    price_date date not null,
    fetched_at timestamptz not null default now(),
    observed_at timestamptz not null,
    market_open_at timestamptz,
    exchange text,
    provider_symbol text,
    unit text not null default 'troy_ounce' check (unit='troy_ounce'),
    price_per_gram numeric(24,8) not null check(price_per_gram>0 and price_per_gram<'Infinity'::numeric),
    price_per_troy_ounce numeric(24,8) not null check(price_per_troy_ounce>0 and price_per_troy_ounce<'Infinity'::numeric),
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
    price_per_unit jsonb not null check(jsonb_typeof(price_per_unit)='object'),
    melt_price_per_gram jsonb not null check(jsonb_typeof(melt_price_per_gram)='object'),
    currency_info jsonb not null check(jsonb_typeof(currency_info)='object'),
    raw_response jsonb not null check(jsonb_typeof(raw_response)='object'),
    unique(metal,currency,price_date)
);
create index precious_metal_price_latest on public.precious_metal_price(currency,metal,price_date desc);

alter table public.other_asset
    add column asset_type text not null default 'other' check(asset_type in ('gold','silver','platinum','other')),
    add column quantity_grams numeric(18,6),
    add column metal_price_id uuid references public.precious_metal_price(id),
    add constraint other_asset_metal_quantity check(
        (asset_type='other' and quantity_grams is null and metal_price_id is null)
        or (asset_type<>'other' and quantity_grams is not null and quantity_grams>0 and quantity_grams<=1000000)
    );
create index other_asset_metal_quote on public.other_asset(metal_price_id) where metal_price_id is not null;
create index other_asset_metal_sync on public.other_asset(currency,asset_type) where deleted_at is null and asset_type<>'other';
alter table public.asset_valuation
    add column metal_price_id uuid references public.precious_metal_price(id),
    add column quantity_grams numeric(18,6),
    add constraint asset_valuation_metal_provenance check(
        (metal_price_id is null and quantity_grams is null)
        or (metal_price_id is not null and quantity_grams is not null and quantity_grams>0 and quantity_grams<=1000000 and kind='other')
    );
create unique index asset_valuation_metal_day on public.asset_valuation(asset_id,date) where metal_price_id is not null;
create index asset_valuation_metal_quote on public.asset_valuation(metal_price_id) where metal_price_id is not null;

alter table public.instance_settings enable row level security;
alter table public.precious_metal_request enable row level security;
alter table public.precious_metal_price enable row level security;
revoke all on public.instance_settings,public.precious_metal_request,public.precious_metal_price from public,anon,authenticated;
grant select,insert,update,delete on public.instance_settings,public.precious_metal_request,public.precious_metal_price to service_role;
comment on table public.instance_settings is 'Application-wide configuration; changed only through trusted instance administration.';
comment on table public.precious_metal_request is 'Durable provider request reservations. Failed and interrupted attempts consume quota and are not retried on the same reporting day.';
comment on table public.precious_metal_price is 'One shared GoldAPI observation per metal, instance currency and reporting day; provider observation time remains distinct from the daily capture date.';
comment on column public.asset_valuation.quantity_grams is 'Quantity held at valuation time; later holding edits must not rewrite past valuations.';
notify pgrst, 'reload schema';
