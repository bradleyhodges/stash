alter table public.user_preferences
    add column use_historical_loan_rate_scenarios boolean not null default true;

comment on column public.user_preferences.use_historical_loan_rate_scenarios is
    'Include historical rate scenarios in loan projections; the current-rate estimate is always available.';
