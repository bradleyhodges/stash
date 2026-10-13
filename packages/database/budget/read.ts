import "server-only";
import { readBillMatchingProjection } from "../budget-matching/read";
import { employerDto, employmentDto, rentalDto } from "../income/read";
import { readPayeeNames } from "../payees/read";
import { collectRows, DomainError, queryTimeout } from "../query";
import { createSupabaseServiceClient, type SupabaseClient } from "../server";
import { readTransactionCategories } from "../transactions/categories";
import { readBankAccounts } from "../wealth/accounts";
import { liabilityDto } from "../wealth/read";
import type { Budget } from "../wealth/types";
import type { SavingsAllocation } from "./allocation-types";
import { allocateBudget } from "./allocations";
import { budgetCategoryCatalogue } from "./categories";
import { composeBudgetPlan } from "./compose";
import { readBudgetEditor } from "./editor-read";
import type { BudgetPriority } from "./editor-types";
import { loanPayoffDetails } from "./loan-payoff";

/** Complete, owner-scoped plan. Only cached bank balances are read; no provider calls or RPCs. */
export async function readBudgetPlan(
    user: string,
    asOf: string,
    db?: SupabaseClient,
    signal?: AbortSignal,
) {
    const client = db ?? (await createSupabaseServiceClient());
    const editor = await readBudgetEditor(client, user, signal);
    const [
        budgets,
        jobs,
        rentals,
        properties,
        debts,
        accounts,
        assignments,
        allocations,
        goals,
        categories,
        loanDetails,
    ] = await Promise.all([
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
        collectRows((from, to) =>
            client
                .from("budget_assignment")
                .select("*")
                .eq("user", user)
                .order("source_key")
                .range(from, to)
                .abortSignal(queryTimeout(signal)),
        ),
        collectRows((from, to) =>
            client
                .from("budget_allocation")
                .select("*")
                .eq("user", user)
                .is("deleted_at", null)
                .order("id")
                .range(from, to)
                .abortSignal(queryTimeout(signal)),
        ),
        collectRows((from, to) =>
            client
                .from("wealth_goal")
                .select("*")
                .eq("user", user)
                .is("deleted_at", null)
                .order("id")
                .range(from, to)
                .abortSignal(queryTimeout(signal)),
        ),
        readTransactionCategories(user, client, signal),
        collectRows((from, to) =>
            client
                .from("redbark_account_details")
                .select(
                    "account_id,payload,observed_at,redbark_account!redbark_account_details_user_redbark_id_account_id_fkey!inner(user,deleted_at)",
                )
                .eq("redbark_account.user", user)
                .is("redbark_account.deleted_at", null)
                .is("deleted_at", null)
                .order("account_id")
                .range(from, to)
                .abortSignal(queryTimeout(signal)),
        ),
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
    const detailsByAccount = new Map(
        loanDetails.map((details) => [details.account_id, details]),
    );
    const accountsById = new Map(
        accounts.map((account) => [account.id, account]),
    );
    const plan = composeBudgetPlan(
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
            liabilities: debts.map((loan) => {
                const dto = liabilityDto(loan, accounts);
                const details = detailsByAccount.get(loan.linked_account ?? "");
                return {
                    ...dto,
                    payoff: loanPayoffDetails(
                        dto,
                        details?.payload,
                        details?.observed_at,
                        loan.wealth_interest_rate ?? loan.interest_rate_annum,
                        accountsById.get(loan.linked_account ?? "")
                            ?.institution ?? null,
                    ),
                    paymentFrequencyKnown:
                        loan.wealth_frequency !== null ||
                        ["week", "fortnight", "month", "annum"].includes(
                            loan.min_payment_freq ?? "",
                        ),
                };
            }),
        },
        asOf,
    );
    const incomeAccounts = Object.fromEntries([
        ...jobs.map((job) => {
            const dto = employmentDto(job, employers);
            return [`employment:${dto.id}`, dto.linkedAccountId] as const;
        }),
        ...rentals.map((rent) => {
            const dto = rentalDto(
                rent,
                ownedProperties.get(rent.property_id) ?? "Property",
            );
            return [`rental:${dto.id}`, dto.linkedAccountId] as const;
        }),
    ]);
    const payeeNames = await readPayeeNames(
        client,
        user,
        assignments.flatMap((assignment) =>
            assignment.payee_id ? [assignment.payee_id] : [],
        ),
        signal,
    );
    const allocated = allocateBudget(
        plan,
        assignments.map((a) => ({
            sourceKey: a.source_key,
            category: a.category,
            merchant: a.payee_id
                ? (payeeNames.get(a.payee_id) ?? a.merchant)
                : a.merchant,
            payeeId: a.payee_id,
            description: a.description,
            tags: a.tags,
            showInBillsCalendar: a.show_in_bills_calendar,
            notifyUpcomingPayments: a.notify_upcoming_payments,
            accountId: a.account_id,
            fundingSourceKey: a.funding_source_key,
            priority: a.priority as BudgetPriority,
            extraMonthlyPayment: a.extra_monthly_payment,
        })),
        allocations.map(
            (a): SavingsAllocation => ({
                id: a.id,
                name: a.name,
                preset: a.preset as SavingsAllocation["preset"],
                mode: a.mode as SavingsAllocation["mode"],
                amount: a.amount,
                accountId: a.account_id,
                goalId: a.goal_id,
                enabled: a.enabled,
            }),
        ),
        accounts.map(
            ({
                id,
                name,
                currency,
                institution,
                type,
                number,
                institutionLogo,
            }) => {
                // Distinguish similarly named accounts without exposing full account numbers in the plan.
                // const ending = number?.replace(/\D/g, "").slice(-4);
                return {
                    id,
                    name: [
                        name,
                        // institution,
                        // ending?.length === 4 ? `••${ending}` : null,
                    ]
                        .filter(Boolean)
                        .join(" · "),
                    currency,
                    institution,
                    institutionLogo,
                    type,
                };
            },
        ),
        goals.map((g) => ({
            id: g.id,
            name: g.name,
            currency: g.currency,
            targetAmount: g.target_amount,
            savedAmount: g.saved_amount,
            targetDate: g.target_date,
        })),
        incomeAccounts,
    );
    const monthStart = `${asOf.slice(0, 7)}-01`;
    const nextMonth = new Date(`${monthStart}T00:00:00Z`);
    nextMonth.setUTCMonth(nextMonth.getUTCMonth() + 1);
    const [matching, latestEditor] = await Promise.all([
        readBillMatchingProjection(
            user,
            monthStart,
            nextMonth.toISOString().slice(0, 10),
        ),
        readBudgetEditor(client, user, signal),
    ]);
    if (latestEditor.revision !== editor.revision)
        throw new DomainError(
            "Your budget changed while loading. Reload the plan.",
            409,
        );
    allocated.editor = editor;
    allocated.categories = budgetCategoryCatalogue(categories);
    for (const entry of allocated.entries) {
        if (entry.direction === "expense")
            entry.matching = matching.statuses.get(entry.id) ?? {
                status: "needs_matching",
                ruleId: null,
                transactionCount: 0,
                amount: 0,
                lastPaidDate: null,
            };
    }
    return allocated;
}
