-- Dates belong to their source record; the budget references sources without copying rows.
alter table public.liability add column if not exists next_payment_date date;
alter table public.employment add column if not exists next_pay_date date;
comment on column public.liability.next_payment_date is 'Anchor for the recurring repayment schedule. NULL means the due date is not configured.';
comment on column public.employment.next_pay_date is 'Anchor for the regular pay cycle. Required to establish fortnightly, four-weekly or two-monthly payment phase.';
notify pgrst, 'reload schema';
