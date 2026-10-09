-- User choices are overlays; ingestion remains the source of the bank record.
create table public.transaction_rule (
 id uuid primary key default gen_random_uuid(),
 "user" text not null references public."User"(id) on delete cascade,
 name text not null check (length(name) between 1 and 120),
 pattern text not null check (length(pattern) between 2 and 160),
 category text not null check (length(category) between 1 and 100),
 direction text not null default 'any' check (direction in ('any','income','expense')),
 is_transfer boolean not null default false,
 enabled boolean not null default true,
 created_at timestamptz not null default now()
);
create index transaction_rule_user_idx on public.transaction_rule("user",created_at);

create table public.transaction_annotation (
 "user" text not null references public."User"(id) on delete cascade,
 user_redbark_id text not null,
 account_id text not null,
 transaction_id text not null,
 category text not null check (length(category) between 1 and 100),
 note text not null default '' check (length(note)<=1000),
 is_transfer boolean not null default false,
 updated_at timestamptz not null default now(),
 primary key ("user",user_redbark_id,account_id,transaction_id)
);

create table public.recurring_decision (
 "user" text not null references public."User"(id) on delete cascade,
 group_key text not null check (length(group_key) between 1 and 200),
 decision text not null check (decision in ('accepted','dismissed')),
 budget_id text references public.wealth_budget(id) on delete set null,
 created_at timestamptz not null default now(),
 primary key ("user",group_key)
);

alter table public.transaction_rule enable row level security;
alter table public.transaction_annotation enable row level security;
alter table public.recurring_decision enable row level security;
revoke all on public.transaction_rule,public.transaction_annotation,public.recurring_decision from anon,authenticated;
grant all on public.transaction_rule,public.transaction_annotation,public.recurring_decision to service_role;

-- Called only by the authenticated application server. Recheck feed ownership
-- inside the write transaction rather than relying on the submitted IDs.
create function public.stash_annotate_transaction(p_user text,p_connection text,p_account text,p_transaction text,p_category text,p_note text,p_transfer boolean)
returns void language plpgsql security invoker set search_path='' as $$
begin
 if not exists(select 1 from public.redbark_transaction t join public.user_redbark u on u.id=t.user_redbark_id where u."user"=p_user and t.user_redbark_id=p_connection and t.account_id=p_account and t.id=p_transaction and t.deleted_at is null) then
  raise exception 'Transaction not found' using errcode='P0002';
 end if;
 insert into public.transaction_annotation("user",user_redbark_id,account_id,transaction_id,category,note,is_transfer)
 values(p_user,p_connection,p_account,p_transaction,p_category,p_note,p_transfer)
 on conflict ("user",user_redbark_id,account_id,transaction_id) do update set category=excluded.category,note=excluded.note,is_transfer=excluded.is_transfer,updated_at=now();
end $$;

-- Serialise a user's suggestion decisions so simultaneous accepts cannot create
-- duplicate bills. Candidate values are recomputed by the server from the cache.
create function public.stash_decide_recurring(p_user text,p_key text,p_decision text,p_name text,p_direction text,p_amount numeric,p_currency text,p_frequency text,p_due date)
returns text language plpgsql security invoker set search_path='' as $$
declare existing public.recurring_decision; new_id text;
begin
 perform 1 from public."User" where id=p_user for update;
 if not found then raise exception 'User not found' using errcode='P0002'; end if;
 select * into existing from public.recurring_decision where "user"=p_user and group_key=p_key;
 if found then return existing.budget_id; end if;
 if p_decision not in ('accepted','dismissed') then raise exception 'Invalid decision' using errcode='22023'; end if;
 if p_decision='accepted' then
  insert into public.wealth_budget("user",name,direction,amount,currency,frequency,next_due)
  values(p_user,p_name,p_direction,p_amount,p_currency,p_frequency,p_due) returning id into new_id;
 end if;
 insert into public.recurring_decision("user",group_key,decision,budget_id) values(p_user,p_key,p_decision,new_id);
 return new_id;
end $$;
revoke all on function public.stash_annotate_transaction(text,text,text,text,text,text,boolean),public.stash_decide_recurring(text,text,text,text,text,numeric,text,text,date) from public,anon,authenticated;
grant execute on function public.stash_annotate_transaction(text,text,text,text,text,text,boolean),public.stash_decide_recurring(text,text,text,text,text,numeric,text,text,date) to service_role;
