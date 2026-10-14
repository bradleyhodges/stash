alter table public.liability
    add column credit_minimum_percentage numeric,
    add column credit_minimum_floor numeric,
    add constraint liability_credit_minimum_rule check (
        (credit_minimum_percentage is null and credit_minimum_floor is null)
        or (credit_minimum_percentage is not null
            and credit_minimum_percentage > 0 and credit_minimum_percentage <= 100
            and scale(credit_minimum_percentage) <= 3
            and (credit_minimum_floor is null or (credit_minimum_floor >= 0 and credit_minimum_floor <= 1000000000000 and scale(credit_minimum_floor) <= 2))
            and coalesce(wealth_type, type::text) in ('credit', 'credit_card')
            and wealth_frequency is not null and wealth_frequency = 'month'
            and not ('minimumPayment' = any(synced_fields)))
    );

comment on column public.liability.credit_minimum_percentage is
    'Monthly percentage of the balance owing. Null retains a legacy fixed repayment until edited.';
comment on column public.liability.credit_minimum_floor is
    'Optional monthly minimum in the liability currency; capped at the balance owing.';
