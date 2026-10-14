alter table public.budget_editor_state
    add column payday_source text not null default 'all:fortnight'
    constraint budget_editor_payday_source_check check (
        length(payday_source) <= 160 and
        payday_source ~ '^(all:(fortnight|month)|(employment|rental|budget):[a-zA-Z0-9_-]+)$'
    );

comment on column public.budget_editor_state.payday_source is
    'Default income view for the payday plan: combined fortnight/month or an owned income source key.';

notify pgrst, 'reload schema';
