alter table public.rental_income
    add column payment_start_date date,
    add constraint rental_income_payment_window_check
        check (payment_start_date is null or payment_start_date <= next_due);

comment on column public.rental_income.payment_start_date is
    'Earliest receipt date included in rent reconciliation. NULL starts with next_due; an earlier date includes advance rent without adding older scheduled cycles.';
