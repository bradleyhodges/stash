-- Keep rent reconciliation on one payment rail so Stripe payouts cannot count twice.
-- Existing agreements remain unconfigured until their owner chooses a source.
alter table public.rental_income add column payment_provider text
    check (payment_provider in ('bank', 'stripe'));

-- Expanded refund/dispute sources identify the original charge without retaining payment details.
alter table public.stripe_transaction add column related_source_id text;
create index stripe_transaction_source_idx on public.stripe_transaction("user", connection_id, source_id)
    where source_id is not null;

alter table public.notification_delivery drop constraint notification_delivery_event_check;
alter table public.notification_delivery add constraint notification_delivery_event_check
    check (event in ('monthly_digest', 'bill_due', 'large_purchase', 'rent_overdue', 'test'));
