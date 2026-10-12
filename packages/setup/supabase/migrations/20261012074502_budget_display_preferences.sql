alter table public.budget_editor_state
    add column show_category_totals boolean not null default false,
    add column show_cents boolean not null default true;

notify pgrst, 'reload schema';
