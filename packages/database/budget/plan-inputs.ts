import "server-only";
import {
    EMPLOYER_COLUMNS,
    EMPLOYMENT_COLUMNS,
    RENTAL_COLUMNS,
} from "../income/projections";
import { employerDto } from "../income/read";
import { collectRows, queryTimeout } from "../query";
import type { SupabaseClient } from "../server";
import { readTransactionCategories } from "../transactions/categories";
import { readBankAccountContext } from "../wealth/accounts";
import { LIABILITY_COLUMNS } from "../wealth/rows";

/** Complete plan inputs with only the columns and owned references used by composition. */
export async function readBudgetPlanInputs(
    client: SupabaseClient,
    user: string,
    signal?: AbortSignal,
) {
    const [
        budgets,
        jobs,
        rentals,
        debts,
        bank,
        assignments,
        allocations,
        goals,
        categories,
    ] = await Promise.all([
        collectRows((from, to) =>
            client
                .from("budget")
                .select("id,name,direction,amount,currency,frequency,next_due")
                .eq("user", user)
                .is("deleted_at", null)
                .order("id")
                .range(from, to)
                .abortSignal(queryTimeout(signal)),
        ),
        collectRows((from, to) =>
            client
                .from("employment")
                .select(EMPLOYMENT_COLUMNS)
                .eq("user", user)
                .is("deleted_at", null)
                .order("id")
                .range(from, to)
                .abortSignal(queryTimeout(signal)),
        ),
        collectRows((from, to) =>
            client
                .from("rental_income")
                .select(
                    `${RENTAL_COLUMNS},property!rental_income_property_id_fkey!inner(name)`,
                )
                .eq("user", user)
                .eq("property.user", user)
                .is("deleted_at", null)
                .is("property.deleted_at", null)
                .order("id")
                .range(from, to)
                .abortSignal(queryTimeout(signal)),
        ),
        collectRows((from, to) =>
            client
                .from("liability")
                .select(LIABILITY_COLUMNS)
                .eq("user", user)
                .is("deleted_at", null)
                .order("id")
                .range(from, to)
                .abortSignal(queryTimeout(signal)),
        ),
        readBankAccountContext(user, client, undefined, signal),
        collectRows((from, to) =>
            client
                .from("budget_assignment")
                .select(
                    "source_key,category,merchant,payee_id,description,tags,show_in_bills_calendar,notify_upcoming_payments,account_id,funding_source_key,priority,extra_monthly_payment",
                )
                .eq("user", user)
                .order("source_key")
                .range(from, to)
                .abortSignal(queryTimeout(signal)),
        ),
        collectRows((from, to) =>
            client
                .from("budget_allocation")
                .select("id,name,preset,mode,amount,account_id,goal_id,enabled")
                .eq("user", user)
                .is("deleted_at", null)
                .order("id")
                .range(from, to)
                .abortSignal(queryTimeout(signal)),
        ),
        collectRows((from, to) =>
            client
                .from("wealth_goal")
                .select(
                    "id,name,currency,target_amount,saved_amount,target_date",
                )
                .eq("user", user)
                .is("deleted_at", null)
                .order("id")
                .range(from, to)
                .abortSignal(queryTimeout(signal)),
        ),
        readTransactionCategories(user, client, signal),
    ]);
    // Archived employer names remain available only through this owner's employment references.
    const ids = [
        ...new Set(jobs.flatMap((job) => (job.employer ? [job.employer] : []))),
    ];
    const employers: ReturnType<typeof employerDto>[] = [];
    for (let i = 0; i < ids.length; i += 50) {
        const batch = ids.slice(i, i + 50);
        const [privateRows, sharedRows] = await Promise.all([
            collectRows((from, to) =>
                client
                    .from("employer")
                    .select(EMPLOYER_COLUMNS)
                    .eq("user", user)
                    .in("id", batch)
                    .order("id")
                    .range(from, to)
                    .abortSignal(queryTimeout(signal)),
            ),
            collectRows((from, to) =>
                client
                    .from("employer")
                    .select(EMPLOYER_COLUMNS)
                    .is("user", null)
                    .in("id", batch)
                    .order("id")
                    .range(from, to)
                    .abortSignal(queryTimeout(signal)),
            ),
        ]);
        employers.push(
            ...privateRows.map(employerDto),
            ...sharedRows.map(employerDto),
        );
    }
    return {
        budgets,
        jobs,
        rentals,
        debts,
        accounts: bank.accounts,
        detailsByAccount: bank.detailsByAccount,
        assignments,
        allocations,
        goals,
        categories,
        employers,
    };
}
