-- Planning metadata references source records; money is never moved by these tables.
create table public.budget_assignment (
    "user" text not null references public."User"(id) on delete cascade,
    source_key text not null check (source_key ~ '^(employment|rental|liability|budget):.+$'),
    category text not null check (length(category) between 1 and 100),
    merchant text not null default '' check (length(merchant) <= 160),
    account_id text references public.redbark_account(id) on delete set null,
    funding_source_key text check (funding_source_key ~ '^(employment|rental|budget):.+$'),
    updated_at timestamptz not null default now(),
    primary key ("user", source_key)
);
create table public.budget_allocation (
    id uuid primary key default gen_random_uuid(),
    "user" text not null references public."User"(id) on delete cascade,
    name text not null check (length(name) between 1 and 160),
    preset text not null check (preset in ('cash_savings','emergency_fund','holiday','investments','custom')),
    mode text not null check (mode in ('fixed','percent','remainder')),
    amount numeric(14,2) not null check (amount >= 0 and amount <= 1000000000),
    account_id text references public.redbark_account(id) on delete set null,
    goal_id text references public.wealth_goal(id) on delete set null,
    enabled boolean not null default true,
    deleted_at timestamptz,
    updated_at timestamptz not null default now(),
    check (mode <> 'percent' or amount <= 100),
    check (mode <> 'remainder' or amount = 0)
);
create unique index budget_allocation_remainder on public.budget_allocation("user") where mode='remainder' and enabled and deleted_at is null;
create unique index budget_allocation_goal on public.budget_allocation("user",goal_id) where deleted_at is null;
create unique index budget_allocation_preset on public.budget_allocation("user",preset) where preset<>'custom' and deleted_at is null;
create index budget_allocation_owner on public.budget_allocation("user") where deleted_at is null;
create index budget_assignment_account on public.budget_assignment(account_id);
create index budget_allocation_account on public.budget_allocation(account_id);
create index budget_allocation_goal_reference on public.budget_allocation(goal_id);
alter table public.budget_assignment enable row level security;
alter table public.budget_allocation enable row level security;
revoke all on public.budget_assignment,public.budget_allocation from public,anon,authenticated;
grant select,insert,update,delete on public.budget_assignment,public.budget_allocation to service_role;
comment on table public.budget_assignment is 'Owner-scoped categories and funding destinations. Source ownership is checked by the application transaction.';
comment on table public.budget_allocation is 'Planned savings only. Does not change transactions, goal saved amounts or account balances.';
notify pgrst, 'reload schema';
