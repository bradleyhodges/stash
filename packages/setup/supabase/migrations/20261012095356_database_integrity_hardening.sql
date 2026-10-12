-- These are owner identities, not active-record identities: archived history stays linked.
-- Keep the existing delete actions, clearing only optional references, never their owner.
set local lock_timeout = '5s';
set local statement_timeout = '2min';

create unique index redbark_account_owner_id on public.redbark_account("user", id);
create unique index wealth_goal_owner_id on public.wealth_goal("user", id);
create unique index budget_owner_id on public.budget("user", id);
create unique index property_owner_id on public.property("user", id);
create unique index push_subscription_owner_id on public.push_subscription("user", id);

alter table public.budget_allocation
    drop constraint budget_allocation_account_id_fkey,
    add constraint budget_allocation_account_id_fkey
    foreign key ("user", account_id) references public.redbark_account("user", id)
    on delete set null (account_id) not valid;

alter table public.budget_allocation
    drop constraint budget_allocation_goal_id_fkey,
    add constraint budget_allocation_goal_id_fkey
    foreign key ("user", goal_id) references public.wealth_goal("user", id)
    on delete set null (goal_id) not valid;

alter table public.budget_assignment
    drop constraint budget_assignment_account_id_fkey,
    add constraint budget_assignment_account_id_fkey
    foreign key ("user", account_id) references public.redbark_account("user", id)
    on delete set null (account_id) not valid;

alter table public.recurring_decision
    drop constraint recurring_decision_budget_id_fkey,
    add constraint recurring_decision_budget_id_fkey
    foreign key ("user", budget_id) references public.budget("user", id)
    on delete set null (budget_id) not valid;

alter table public.employment
    drop constraint employment_linked_pay_account_fkey,
    add constraint employment_linked_pay_account_fkey
    foreign key ("user", linked_pay_account) references public.redbark_account("user", id)
    on update cascade on delete set null (linked_pay_account) not valid;

alter table public.liability
    drop constraint liability_linked_account_fkey,
    add constraint liability_linked_account_fkey
    foreign key ("user", linked_account) references public.redbark_account("user", id)
    on update cascade on delete set null (linked_account) not valid;

alter table public.property
    drop constraint property_loan1_linked_liability_fkey,
    add constraint property_loan1_linked_liability_fkey
    foreign key ("user", loan1_linked_liability) references public.liability("user", id)
    on update cascade on delete set null (loan1_linked_liability) not valid;

alter table public.property
    drop constraint property_loan2_linked_liability_fkey,
    add constraint property_loan2_linked_liability_fkey
    foreign key ("user", loan2_linked_liability) references public.liability("user", id)
    on update cascade on delete set null (loan2_linked_liability) not valid;

alter table public.property
    drop constraint property_loan3_linked_liability_fkey,
    add constraint property_loan3_linked_liability_fkey
    foreign key ("user", loan3_linked_liability) references public.liability("user", id)
    on update cascade on delete set null (loan3_linked_liability) not valid;

alter table public.property
    drop constraint property_loan4_linked_liability_fkey,
    add constraint property_loan4_linked_liability_fkey
    foreign key ("user", loan4_linked_liability) references public.liability("user", id)
    on update cascade on delete set null (loan4_linked_liability) not valid;

alter table public.vehicle
    drop constraint vehicle_loan_linked_liability_fkey,
    add constraint vehicle_loan_linked_liability_fkey
    foreign key ("user", loan_linked_liability) references public.liability("user", id)
    on update cascade on delete set null (loan_linked_liability) not valid;

alter table public.rental_income
    drop constraint rental_income_property_id_fkey,
    add constraint rental_income_property_id_fkey
    foreign key ("user", property_id) references public.property("user", id)
    not valid;

alter table public.rental_income
    drop constraint rental_income_linked_account_fkey,
    add constraint rental_income_linked_account_fkey
    foreign key ("user", linked_account) references public.redbark_account("user", id)
    not valid;

alter table public.notification_delivery
    drop constraint notification_delivery_device_id_fkey,
    add constraint notification_delivery_device_id_fkey
    foreign key ("user", device_id) references public.push_subscription("user", id)
    on delete set null (device_id) not valid;

alter table public.vehicle
    add constraint vehicle_registration_linked_budget_fkey
    foreign key ("user", registration_linked_budget) references public.budget("user", id)
    on delete set null (registration_linked_budget) not valid;

alter table public.vehicle
    add constraint vehicle_insurance_linked_budget_fkey
    foreign key ("user", insurance_linked_budget) references public.budget("user", id)
    on delete set null (insurance_linked_budget) not valid;

alter table public.vehicle
    add constraint vehicle_servicing_linked_budget_fkey
    foreign key ("user", servicing_linked_budget) references public.budget("user", id)
    on delete set null (servicing_linked_budget) not valid;

-- Validate the replacement constraints before the migration can commit.
alter table public.budget_allocation validate constraint budget_allocation_account_id_fkey;
alter table public.budget_allocation validate constraint budget_allocation_goal_id_fkey;
alter table public.budget_assignment validate constraint budget_assignment_account_id_fkey;
alter table public.recurring_decision validate constraint recurring_decision_budget_id_fkey;
alter table public.employment validate constraint employment_linked_pay_account_fkey;
alter table public.liability validate constraint liability_linked_account_fkey;
alter table public.property validate constraint property_loan1_linked_liability_fkey;
alter table public.property validate constraint property_loan2_linked_liability_fkey;
alter table public.property validate constraint property_loan3_linked_liability_fkey;
alter table public.property validate constraint property_loan4_linked_liability_fkey;
alter table public.vehicle validate constraint vehicle_loan_linked_liability_fkey;
alter table public.rental_income validate constraint rental_income_property_id_fkey;
alter table public.rental_income validate constraint rental_income_linked_account_fkey;
alter table public.notification_delivery validate constraint notification_delivery_device_id_fkey;
alter table public.vehicle validate constraint vehicle_registration_linked_budget_fkey;
alter table public.vehicle validate constraint vehicle_insurance_linked_budget_fkey;
alter table public.vehicle validate constraint vehicle_servicing_linked_budget_fkey;

-- These checks already protect new writes; the audited historical rows satisfy them too.
alter table public.employment validate constraint employment_income_dates;
alter table public.employment validate constraint employment_income_days;
alter table public.employment validate constraint employment_income_rates;

-- employment.employer intentionally remains a scalar FK: shared employers have no owner.
notify pgrst, 'reload schema';
