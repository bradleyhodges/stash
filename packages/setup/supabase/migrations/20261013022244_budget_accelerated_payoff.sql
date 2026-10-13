alter table public.budget_assignment
    add column extra_monthly_payment numeric(14,2) not null default 0,
    add constraint budget_assignment_extra_payment_check check (
        extra_monthly_payment between 0 and 1000000000
        and (extra_monthly_payment = 0 or source_key like 'liability:%')
    );

comment on column public.budget_assignment.extra_monthly_payment is
    'Monthly budget top-up above the linked liability payment; does not change lender terms.';
