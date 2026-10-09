import "server-only";
import { employerDto, employmentDto, rentalDto } from "../income/read";
import { collectRows, queryTimeout } from "../query";
import { createSupabaseServiceClient, type SupabaseClient } from "../server";
import { readBankAccounts } from "../wealth/accounts";
import { liabilityDto } from "../wealth/read";
import type { Budget } from "../wealth/types";
import { composeBudgetPlan } from "./compose";

/** Complete, owner-scoped plan. Only cached bank balances are read; no provider calls or RPCs. */
export async function readBudgetPlan(
    user: string,
    asOf: string,
    db?: SupabaseClient,
    signal?: AbortSignal,
) {
    const client = db ?? (await createSupabaseServiceClient());
    const [budgets, jobs, rentals, properties, debts, accounts] =
        await Promise.all([
            collectRows((from, to) =>
                client
                    .from("budget")
                    .select("*")
                    .eq("user", user)
                    .is("deleted_at", null)
                    .order("id")
                    .range(from, to)
                    .abortSignal(queryTimeout(signal)),
            ),
            collectRows((from, to) =>
                client
                    .from("employment")
                    .select("*")
                    .eq("user", user)
                    .is("deleted_at", null)
                    .order("id")
                    .range(from, to)
                    .abortSignal(queryTimeout(signal)),
            ),
            collectRows((from, to) =>
                client
                    .from("rental_income")
                    .select("*")
                    .eq("user", user)
                    .is("deleted_at", null)
                    .order("id")
                    .range(from, to)
                    .abortSignal(queryTimeout(signal)),
            ),
            collectRows((from, to) =>
                client
                    .from("property")
                    .select("id,name")
                    .eq("user", user)
                    .is("deleted_at", null)
                    .order("id")
                    .range(from, to)
                    .abortSignal(queryTimeout(signal)),
            ),
            collectRows((from, to) =>
                client
                    .from("liability")
                    .select("*")
                    .eq("user", user)
                    .is("deleted_at", null)
                    .order("id")
                    .range(from, to)
                    .abortSignal(queryTimeout(signal)),
            ),
            readBankAccounts(user, client),
        ]);
    // Shared employer names are only accessible through this owner's employment references.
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
                    .select("*")
                    .eq("user", user)
                    .in("id", batch)
                    .order("id")
                    .range(from, to)
                    .abortSignal(queryTimeout(signal)),
            ),
            collectRows((from, to) =>
                client
                    .from("employer")
                    .select("*")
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
    const ownedProperties = new Map(
        properties.map((p) => [p.id, p.name ?? "Property"]),
    );
    return composeBudgetPlan(
        {
            budgets: budgets.map(
                (b): Budget => ({
                    id: b.id,
                    name: b.name,
                    direction: b.direction as Budget["direction"],
                    amount: b.amount,
                    currency: b.currency,
                    frequency: b.frequency as Budget["frequency"],
                    nextDue: b.next_due,
                }),
            ),
            employments: jobs.map((job) => employmentDto(job, employers)),
            rentals: rentals.flatMap((r) => {
                const property = ownedProperties.get(r.property_id);
                return property === undefined ? [] : [rentalDto(r, property)];
            }),
            liabilities: debts.map((loan) => ({
                ...liabilityDto(loan, accounts),
                paymentFrequencyKnown:
                    loan.wealth_frequency !== null ||
                    ["week", "fortnight", "month", "annum"].includes(
                        loan.min_payment_freq ?? "",
                    ),
            })),
        },
        asOf,
    );
}
