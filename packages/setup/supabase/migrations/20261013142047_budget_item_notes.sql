alter table public.budget_assignment
    add column description text not null default '' check (length(description) <= 2000),
    add column tags text[] not null default '{}' check (cardinality(tags) <= 20);

create function public.stash_budget_tags_valid(value text[]) returns boolean
language sql immutable set search_path = '' as $$
    select not exists (select 1 from unnest(value) as tag where tag is null or length(btrim(tag)) not between 1 and 40)
$$;
alter table public.budget_assignment add constraint budget_assignment_tags_valid
    check (public.stash_budget_tags_valid(tags));
revoke all on function public.stash_budget_tags_valid(text[]) from public, anon, authenticated;
grant execute on function public.stash_budget_tags_valid(text[]) to service_role;

alter domain public.wealth_frequency drop constraint wealth_frequency_check;
alter domain public.wealth_frequency add constraint wealth_frequency_check
    check (value in ('week','fortnight','month','two-months','quarter','year'));

alter table public.liability drop constraint liability_wealth_values;
alter table public.liability add constraint liability_wealth_values check (
    (wealth_start_balance is null or (wealth_start_balance >= 0 and wealth_start_balance < 'Infinity'::numeric))
    and (current_balance is null or (current_balance >= 0 and current_balance < 'Infinity'::numeric))
    and (wealth_minimum_payment is null or (wealth_minimum_payment >= 0 and wealth_minimum_payment < 'Infinity'::numeric))
    and (wealth_interest_rate is null or wealth_interest_rate between 0 and 100)
    and currency ~ '^[A-Z]{3}$'
    and (wealth_type is null or wealth_type in ('mortgage','vehicle','personal','credit','other'))
    and (wealth_frequency is null or wealth_frequency in ('week','fortnight','month','two-months','quarter','year'))
);
