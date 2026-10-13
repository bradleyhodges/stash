create table public.payee (
    id text primary key default public.generate_ulid(NULL)::text
        check (id ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'),
    "user" text not null references public."User"(id) on delete cascade,
    name text not null check (length(name) between 1 and 160 and length(btrim(name)) > 0),
    normalized_name text generated always as (lower(btrim(regexp_replace(name, '[[:space:]]+', ' ', 'g')))) stored,
    archived_at timestamptz,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique ("user", normalized_name),
    unique ("user", id)
);

alter table public.payee enable row level security;
revoke all on public.payee from public, anon, authenticated;
grant select, insert, update, delete on public.payee to service_role;

alter table public.budget_assignment add column payee_id text;
alter table public.budget_assignment add constraint budget_assignment_payee_owner
    foreign key ("user", payee_id) references public.payee("user", id);
create index budget_assignment_payee on public.budget_assignment("user", payee_id)
    where payee_id is not null;

insert into public.payee("user", name)
select distinct on ("user", lower(btrim(regexp_replace(merchant, '[[:space:]]+', ' ', 'g'))))
    "user", btrim(regexp_replace(merchant, '[[:space:]]+', ' ', 'g'))
from public.budget_assignment
where length(btrim(regexp_replace(merchant, '[[:space:]]+', ' ', 'g'))) > 0
order by "user", lower(btrim(regexp_replace(merchant, '[[:space:]]+', ' ', 'g'))), merchant;

update public.budget_assignment a set payee_id=p.id, merchant=p.name
from public.payee p
where p."user"=a."user"
    and p.normalized_name=lower(btrim(regexp_replace(a.merchant, '[[:space:]]+', ' ', 'g')));

-- Older clients still read the merchant snapshot; renames invalidate open budget drafts too.
create function public.sync_budget_payee_name() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
    if NEW.name is distinct from OLD.name then
        update public.budget_assignment set merchant=NEW.name, updated_at=now()
        where "user"=NEW."user" and payee_id=NEW.id;
    end if;
    return null;
end;
$$;
revoke all on function public.sync_budget_payee_name() from public, anon, authenticated;
grant execute on function public.sync_budget_payee_name() to service_role;
create trigger payee_budget_names after update of name on public.payee
    for each row execute function public.sync_budget_payee_name();
notify pgrst, 'reload schema';
