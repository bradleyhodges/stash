import "server-only";

import type { SavingsAllocation } from "@repo/shared/budget/allocation-types";
import type { BudgetPriority } from "@repo/shared/budget/editor-types";
import type { Budget } from "@repo/shared/wealth/types";
import { readBillMatchingProjection } from "../budget-matching/read";
import { employmentDto, rentalDto } from "../income/read";
import { readReportingCurrency } from "../instance-config/currency";
import { readPayeeNames } from "../payees/read";
import { createDatabaseClient, type DatabaseClient } from "../server";
import type { Transaction } from "../transaction";
import { liabilityDto } from "../wealth/read";
import { allocateBudget } from "./allocations";
import { budgetCategoryCatalogue } from "./categories";
import { composeBudgetPlan } from "./compose";
import { readBudgetEditor } from "./editor-read";
import { loanPayoffDetails } from "./loan-payoff";
import { readBudgetPlanInputs } from "./plan-inputs";
import { budgetPaymentStart, nextBudgetDueDate } from "./schedule";

/** Read all owned plan inputs and matched payments from one database snapshot. */
export const readBudgetPlan = async (
    user: string,
    asOf: string,
    db?: DatabaseClient,
    signal?: AbortSignal,
): Promise<ReturnType<typeof allocateBudget>> => {
    signal?.throwIfAborted();
    const { $client } = db ?? (await createDatabaseClient());

    // Keep plan inputs, editor state and matching results in one read-only snapshot
    return $client.begin("isolation level repeatable read read only", (sql) =>
        readBudgetPlanInSnapshot(sql, user, asOf, signal),
    );
};

/** Compose a plan with cached bank balances and align bill matching with the same snapshot. */
const readBudgetPlanInSnapshot = async (
    transaction: Transaction,
    user: string,
    asOf: string,
    signal?: AbortSignal,
): Promise<ReturnType<typeof allocateBudget>> => {
    const client = { $client: transaction };
    const [editor, currency] = await Promise.all([
        readBudgetEditor(client, user, signal),
        readReportingCurrency(client, signal),
    ]);
    const {
        budgets,
        jobs,
        rentals,
        debts,
        accounts,
        assignments,
        allocations,
        goals,
        categories,
        employers,
        detailsByAccount,
    } = await readBudgetPlanInputs(client, user, signal);

    const manualBudgets = budgets.map(
        (budget): Budget => ({
            id: budget.id,
            name: budget.name,
            direction: budget.direction as Budget["direction"],
            amount: budget.amount,
            currency: budget.currency,
            frequency: budget.frequency as Budget["frequency"],
            nextDue: budget.next_due,
            additionalDates: budget.additional_dates,
            excludedDates: budget.excluded_dates,
        }),
    );

    // Report this month's status while allowing earlier matched payments to inform the cadence
    const monthStart = `${asOf.slice(0, 7)}-01`;
    const nextMonth = new Date(`${monthStart}T00:00:00Z`);
    nextMonth.setUTCMonth(nextMonth.getUTCMonth() + 1);
    signal?.throwIfAborted();
    const matching = await readBillMatchingProjection(
        user,
        monthStart,
        nextMonth.toISOString().slice(0, 10),
        transaction,
        {
            through: asOf,
            fromBySource: new Map(
                manualBudgets.flatMap((budget) =>
                    budget.direction === "expense"
                        ? [
                              [
                                  `budget:${budget.id}`,
                                  budgetPaymentStart(
                                      budget.nextDue,
                                      budget.frequency,
                                  ),
                              ] as const,
                          ]
                        : [],
                ),
            ),
        },
    );

    const accountsById = new Map(
        accounts.map((account) => [account.id, account]),
    );
    const plan = composeBudgetPlan(
        {
            budgets: manualBudgets,
            employments: jobs.map((job) => employmentDto(job, employers)),
            rentals: rentals.map((r) =>
                rentalDto(r, r.property.name ?? "Property"),
            ),
            liabilities: debts.map((loan) => {
                const dto = liabilityDto(loan, accounts);
                const details = detailsByAccount.get(loan.linked_account ?? "");

                return {
                    ...dto,
                    payoff: loanPayoffDetails(
                        dto,
                        details?.payload,
                        details?.observedAt,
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
        currency,
    );

    // Income records own their receiving accounts while budget assignments own other routes
    const incomeAccounts = Object.fromEntries([
        ...jobs.map(
            (job) => [`employment:${job.id}`, job.linked_pay_account] as const,
        ),
        ...rentals.map(
            (rent) => [`rental:${rent.id}`, rent.linked_account] as const,
        ),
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
                currency: a.currency,
                accountId: a.account_id,
                goalId: a.goal_id,
                enabled: a.enabled,
            }),
        ),
        accounts.map(
            ({ id, name, currency, institution, type, institutionLogo }) => {
                return {
                    id,
                    name: [name].filter(Boolean).join(" · "),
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

    allocated.editor = editor;
    allocated.categories = budgetCategoryCatalogue(categories);

    for (const entry of allocated.entries) {
        // Expose the next due date while retaining the saved anchor for edits and calendar history
        if (entry.budget && entry.schedule) {
            const payment = matching.automaticPaymentDates.get(entry.id);
            if (payment) entry.lastMatchedPaymentDate = payment;

            entry.budget.nextDue = nextBudgetDueDate(
                entry.schedule,
                entry.budget.frequency,
                asOf,
                payment,
            );
        }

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
};
