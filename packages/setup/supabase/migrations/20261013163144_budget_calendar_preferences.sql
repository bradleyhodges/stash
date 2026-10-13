alter table public.budget_assignment
    add column show_in_bills_calendar boolean not null default true,
    add column notify_upcoming_payments boolean not null default false;

comment on column public.budget_assignment.show_in_bills_calendar is
    'Calendar visibility only; hiding a source does not change budget totals.';
comment on column public.budget_assignment.notify_upcoming_payments is
    'Per-source opt-in. Delivery also requires the owner''s upcoming bill notification settings.';
