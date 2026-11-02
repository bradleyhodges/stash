-- Extend the existing queue without changing any recipient's notification preferences.
ALTER TABLE stash.notification_delivery
    DROP CONSTRAINT notification_delivery_event_check;
ALTER TABLE stash.notification_delivery
    ADD CONSTRAINT notification_delivery_event_check
    CHECK (event = ANY (ARRAY['monthly_digest', 'bill_due', 'large_purchase', 'rent_overdue', 'test', 'pro_issue']::text[]));
