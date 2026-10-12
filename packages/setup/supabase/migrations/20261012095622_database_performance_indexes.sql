set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- Full indexes also cover archived references during parent updates and deletes.
-- Owner-first keys support the application's owned relationship lookups.
create index application_audit_actor_idx on public.application_audit (actor);
create index dividend_holding_idx on public.dividend ("user", holding_id);
create index employment_employer_idx on public.employment (employer);
create index employment_pay_account_idx on public.employment ("user", linked_pay_account);
create index liability_linked_account_idx on public.liability ("user", linked_account);
create index notification_delivery_device_idx on public.notification_delivery ("user", device_id);
create index other_asset_liability_idx on public.other_asset ("user", linked_liability);
create index property_loan1_liability_idx on public.property ("user", loan1_linked_liability);
create index property_loan2_liability_idx on public.property ("user", loan2_linked_liability);
create index property_loan3_liability_idx on public.property ("user", loan3_linked_liability);
create index property_loan4_liability_idx on public.property ("user", loan4_linked_liability);
create index recurring_decision_budget_idx on public.recurring_decision ("user", budget_id);
create index rental_income_account_idx on public.rental_income ("user", linked_account);
create index rental_income_property_idx on public.rental_income ("user", property_id);
create index vehicle_liability_idx on public.vehicle ("user", loan_linked_liability);
create index vehicle_registration_budget_idx on public.vehicle ("user", registration_linked_budget);
create index vehicle_insurance_budget_idx on public.vehicle ("user", insurance_linked_budget);
create index vehicle_servicing_budget_idx on public.vehicle ("user", servicing_linked_budget);
create index budget_allocation_owner_account_idx on public.budget_allocation ("user", account_id);
create index budget_allocation_owner_goal_idx on public.budget_allocation ("user", goal_id);
create index budget_assignment_owner_account_idx on public.budget_assignment ("user", account_id);
create index income_rule_owner_all_idx on public.income_rule ("user", id);
create index stripe_transaction_owner_connection_idx on public.stripe_transaction ("user", connection_id);

-- Merchant claims check both active usage and unfinished catalogue matching.
-- Covering both predicates avoids reading wide transaction payload rows twice.
create index redbark_transaction_active_merchant_rules_idx
    on public.redbark_transaction (merchant_id, merchant_rule_version)
    where deleted_at is null;

-- Each retained UNIQUE index has exactly the same keys, collation and predicate.
-- Refuse removal if another migration has changed that equivalence.
do $$
declare candidate record;
begin
    for candidate in
        select * from (values
            ('holding_owner', 'holding_user_id_key'),
            ('super_account_owner', 'super_account_user_id_key'),
            ('budget_owner', 'budget_owner_id'),
            ('wealth_goal_owner', 'wealth_goal_owner_id')
        ) as indexes(redundant, retained)
    loop
        if not exists (
            select 1
            from pg_index old_index
            join pg_index retained_index on retained_index.indrelid = old_index.indrelid
            join pg_class old_relation on old_relation.oid = old_index.indexrelid
            join pg_class retained_relation on retained_relation.oid = retained_index.indexrelid
            where old_index.indexrelid = to_regclass(format('public.%I', candidate.redundant))
              and retained_index.indexrelid = to_regclass(format('public.%I', candidate.retained))
              and not old_index.indisunique and not old_index.indisprimary
              and retained_index.indisunique
              and old_index.indisvalid and retained_index.indisvalid
              and old_relation.relam = retained_relation.relam
              and old_index.indkey = retained_index.indkey
              and old_index.indnkeyatts = retained_index.indnkeyatts
              and old_index.indclass = retained_index.indclass
              and old_index.indcollation = retained_index.indcollation
              and old_index.indoption = retained_index.indoption
              and coalesce(old_index.indexprs::text, '') = coalesce(retained_index.indexprs::text, '')
              and coalesce(old_index.indpred::text, '') = coalesce(retained_index.indpred::text, '')
        ) then
            raise exception 'Index % is no longer redundant with %', candidate.redundant, candidate.retained;
        end if;
        execute format('drop index public.%I', candidate.redundant);
    end loop;
end;
$$;
