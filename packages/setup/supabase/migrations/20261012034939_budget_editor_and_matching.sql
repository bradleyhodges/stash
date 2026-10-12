alter table public.budget_assignment add column priority text not null default 'flexible'
    check (priority in ('essential','important','flexible','optional'));

create table public.budget_editor_state (
    "user" text primary key references public."User"(id) on delete cascade,
    revision text not null default 'initial',
    category_order text[] not null default '{}',
    item_order text[] not null default '{}',
    visible_columns text[] not null default '{merchant,cadence,monthly,weekly,yearly,account,priority,status}',
    updated_at timestamptz not null default now(),
    check (cardinality(category_order)<=100 and cardinality(item_order)<=1000),
    check (visible_columns <@ array['merchant','cadence','monthly','weekly','yearly','account','priority','status'])
);
create table public.budget_matching_rule (
    id uuid primary key,
    "user" text not null references public."User"(id) on delete cascade,
    source_key text not null check (source_key ~ '^(budget|liability):[a-zA-Z0-9_-]+$'),
    name text not null check (length(name) between 1 and 160),
    enabled boolean not null default true,
    currency text not null check (currency ~ '^[A-Z]{3}$'),
    conditions jsonb not null check (jsonb_typeof(conditions)='object'),
    seed_transactions jsonb not null default '[]' check (jsonb_typeof(seed_transactions)='array' and jsonb_array_length(seed_transactions)<=50),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique ("user",source_key)
);
create index redbark_transaction_bill_matching on public.redbark_transaction(user_redbark_id,date,account_id,id) where deleted_at is null and amount<0;
alter table public.budget_editor_state enable row level security;
alter table public.budget_matching_rule enable row level security;
revoke all on public.budget_editor_state,public.budget_matching_rule from public,anon,authenticated;
grant select,insert,update,delete on public.budget_editor_state,public.budget_matching_rule to service_role;

-- Source changes made outside Budget must invalidate an open editor draft too.
create function public.invalidate_budget_editor() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare owner_id text;
begin
    owner_id := case when TG_OP='DELETE' then OLD."user" else NEW."user" end;
    if exists(select 1 from public."User" where id=owner_id) then
        insert into public.budget_editor_state("user",revision) values(owner_id,gen_random_uuid()::text)
        on conflict("user") do update set revision=gen_random_uuid(),updated_at=now();
    end if;
    return null;
end;
$$;
revoke all on function public.invalidate_budget_editor() from public,anon,authenticated;
grant execute on function public.invalidate_budget_editor() to service_role;
create trigger budget_editor_budget after insert or update or delete on public.budget for each row execute function public.invalidate_budget_editor();
create trigger budget_editor_assignment after insert or update or delete on public.budget_assignment for each row execute function public.invalidate_budget_editor();
create trigger budget_editor_employment after insert or update or delete on public.employment for each row execute function public.invalidate_budget_editor();
create trigger budget_editor_rental after insert or update or delete on public.rental_income for each row execute function public.invalidate_budget_editor();
create trigger budget_editor_liability after insert or update or delete on public.liability for each row execute function public.invalidate_budget_editor();
create trigger budget_editor_matching after insert or update or delete on public.budget_matching_rule for each row execute function public.invalidate_budget_editor();
comment on table public.budget_matching_rule is 'Owner-scoped bill rules. All enabled conditions are combined; cached booked charges are projected at read time.';
notify pgrst, 'reload schema';
