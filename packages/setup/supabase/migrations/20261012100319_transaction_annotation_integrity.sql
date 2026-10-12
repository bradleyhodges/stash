set local lock_timeout = '5s';
set local statement_timeout = '2min';

-- Preserve the complete transaction scope without copying owner data into provider rows.
create unique index redbark_transaction_scope_id
    on public.redbark_transaction(user_redbark_id, account_id, id);
create index transaction_annotation_transaction_idx
    on public.transaction_annotation(user_redbark_id, account_id, transaction_id);

-- The existing owner-first annotation unique key supports connection cleanup.
-- user_redbark_id_user_key already makes the referenced owner/connection pair unique.
alter table public.transaction_annotation
    add constraint transaction_annotation_owner_fkey
    foreign key ("user", user_redbark_id) references public.user_redbark("user", id)
    on delete cascade not valid,
    add constraint transaction_annotation_transaction_fkey
    foreign key (user_redbark_id, account_id, transaction_id)
    references public.redbark_transaction(user_redbark_id, account_id, id)
    on delete cascade not valid;

-- Hard deletion or unlinking removes annotations; soft-deleted transactions retain their notes.
alter table public.transaction_annotation validate constraint transaction_annotation_owner_fkey;
alter table public.transaction_annotation validate constraint transaction_annotation_transaction_fkey;

notify pgrst, 'reload schema';
