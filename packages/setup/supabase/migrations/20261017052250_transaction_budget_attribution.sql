alter table public.transaction_annotation
    add column budget_id text references public.budget(id) on delete set null;

create index transaction_annotation_budget_id_idx
    on public.transaction_annotation(budget_id) where budget_id is not null;

comment on column public.transaction_annotation.budget_id is
    'One-off expense attribution. Does not create or modify matching rules.';
