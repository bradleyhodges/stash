import type {
    AllocationPlan,
    BudgetAssignment,
    PaydayPlan,
    PlanAccount,
    ResolvedAllocation,
    RoutedEntry,
    SavingsAllocation,
    TransferDestination,
} from "@repo/shared/budget/allocation-types";
import type { BudgetPlan } from "@repo/shared/budget/types";
import {
    type RecordLink,
    recordHref,
    recordLink,
} from "@repo/shared/records/links";
import type { Goal } from "@repo/shared/wealth/types";
import { defaultBudgetCategory } from "./categories";
import {
    combinedPaydayFrequency,
    paydayIncomes,
    paydayReceivingAccounts,
} from "./payday-options";
import { ANNUAL_PAYMENTS } from "./schedule";

const cents = (amount: number): number =>
    Math.round((amount + Number.EPSILON) * 100);

/**
 * Applies funding routes and planned savings to the composed budget.
 *
 * @param plan - The composed budget in its reporting currency.
 * @param assignments - Assignment and repayment overrides by source.
 * @param allocations - The owner's configured savings allocations.
 * @param accounts - Eligible account records available for links.
 * @param goals - The goals available for allocations.
 * @param incomeAccounts - Receiving account IDs selected on employment and rental records.
 * @param categories - Current category names for unassigned linked sources.
 *
 * @returns Route-ready entries, savings totals and balances for the budget view.
 */
export const allocateBudget = (
    plan: BudgetPlan,
    assignments: BudgetAssignment[],
    allocations: SavingsAllocation[],
    accounts: PlanAccount[],
    goals: Goal[],
    incomeAccounts: Record<string, string | null> = {},
    categories?: AllocationPlan["categories"],
): AllocationPlan => {
    const assigned = new Map(assignments.map((row) => [row.sourceKey, row]));

    // Apply extra loan payments to scheduled amounts and keep income accounts with their source
    const entries: RoutedEntry[] = plan.entries.map((entry) => {
        const assignment = assigned.get(entry.id);
        const extra =
            entry.source === "liability"
                ? (assignment?.extraMonthlyPayment ?? 0)
                : 0;
        const amount =
            entry.loan && entry.amount !== null
                ? entry.loan.scheduledAmount +
                  (extra * 12) / ANNUAL_PAYMENTS[entry.frequency]
                : entry.amount;
        const accountId =
            entry.source === "employment" || entry.source === "rental"
                ? (incomeAccounts[entry.id] ?? null)
                : (assignment?.accountId ?? null);
        const funding =
            entry.direction === "expense"
                ? plan.entries.find(
                      (e) => e.id === assignment?.fundingSourceKey,
                  )
                : undefined;

        return {
            ...entry,
            amount,
            monthlyAmount:
                amount === null
                    ? null
                    : (amount * ANNUAL_PAYMENTS[entry.frequency]) / 12,
            ...(entry.source === "liability"
                ? { extraMonthlyPayment: extra }
                : {}),
            links: {
                ...entry.links,
                source: recordLink(entry.source, entry.sourceId),
                account:
                    accountId && accounts.some((a) => a.id === accountId)
                        ? recordLink("account", accountId)
                        : null,
                funding: funding
                    ? recordLink(funding.source, funding.sourceId)
                    : null,
            },
            priority: assignment?.priority ?? "flexible",
            category:
                assignment?.category ??
                defaultBudgetCategory(entry.source, categories),
            merchant: assignment?.merchant?.trim() || entry.loan?.lender || "",
            payeeId: assignment?.payeeId ?? null,
            description: assignment?.description ?? "",
            tags: assignment?.tags ?? [],
            showInBillsCalendar: assignment?.showInBillsCalendar ?? true,
            notifyUpcomingPayments: assignment?.notifyUpcomingPayments ?? false,
            accountId:
                entry.source === "employment" || entry.source === "rental"
                    ? (incomeAccounts[entry.id] ?? null)
                    : (assignment?.accountId ?? null),
            fundingSourceKey:
                entry.direction === "expense"
                    ? (assignment?.fundingSourceKey ?? null)
                    : null,
        };
    });

    // Rebuild spending from source amounts so draft reapplication cannot double a loan top-up
    const expenses = entries.filter(
        (entry) =>
            entry.active &&
            entry.currency === plan.currency &&
            entry.direction === "expense",
    );
    const monthlyExpenses =
        cents(
            expenses.reduce(
                (sum, entry) => sum + (entry.monthlyAmount ?? 0),
                0,
            ),
        ) / 100;
    plan = {
        ...plan,
        monthlyExpenses,
        annualExpenses:
            cents(
                expenses.reduce(
                    (sum, entry) =>
                        sum +
                        (entry.amount ?? 0) * ANNUAL_PAYMENTS[entry.frequency],
                    0,
                ),
            ) / 100,
        monthlyAvailable: plan.incomplete
            ? null
            : (cents(plan.monthlyIncome) - cents(monthlyExpenses)) / 100,
    };

    // Unlabelled legacy drafts belong to AUD so reporting currency changes preserve their amounts
    const included = allocations.filter(
        (allocation) => (allocation.currency ?? "AUD") === plan.currency,
    );
    const resolved: ResolvedAllocation[] = included.map((allocation) => {
        const goal = goals.find((g) => g.id === allocation.goalId);
        const remaining = goal
            ? Math.max(0, cents(goal.targetAmount) - cents(goal.savedAmount))
            : null;
        const issue =
            allocation.goalId && goal?.currency !== plan.currency
                ? `The linked goal is unavailable or uses another currency. Choose an active ${plan.currency} goal.`
                : null;
        const value =
            allocation.mode === "fixed"
                ? cents(allocation.amount)
                : allocation.mode === "percent"
                  ? Math.round(
                        (cents(plan.monthlyIncome) * allocation.amount) / 100,
                    )
                  : 0;

        return {
            ...allocation,
            currency: plan.currency,
            href: recordHref("allocation", allocation.id),
            links: {
                account:
                    allocation.accountId &&
                    accounts.some((a) => a.id === allocation.accountId)
                        ? recordLink("account", allocation.accountId)
                        : null,
                goal: goal ? recordLink("goal", goal.id) : null,
            },
            goalName: goal?.name ?? null,
            goalRemaining: remaining === null ? null : remaining / 100,
            issue,
            monthlyAmount: !allocation.enabled
                ? 0
                : issue || plan.incomplete
                  ? null
                  : Math.min(value, remaining ?? value) / 100,
        };
    });

    // Fund the remainder only after fixed and percentage allocations
    const fixed = resolved.reduce(
        (sum, a) => sum + cents(a.monthlyAmount ?? 0),
        0,
    );
    const remainder = resolved.find((a) => a.enabled && a.mode === "remainder");
    if (remainder && !remainder.issue && !plan.incomplete) {
        const available = Math.max(
            0,
            cents(plan.monthlyAvailable ?? 0) - fixed,
        );
        remainder.monthlyAmount =
            Math.min(
                available,
                remainder.goalRemaining === null
                    ? available
                    : cents(remainder.goalRemaining),
            ) / 100;
    }
    const savings = resolved.reduce(
        (sum, a) => sum + cents(a.monthlyAmount ?? 0),
        0,
    );

    return {
        ...plan,
        entries,
        accounts: accounts.map((a) => ({
            ...a,
            href: recordHref("account", a.id),
        })),
        goals: goals.map((g) => ({ ...g, href: recordHref("goal", g.id) })),
        allocations: resolved,
        monthlySavings: savings / 100,
        monthlyUnallocated:
            plan.monthlyAvailable === null ||
            resolved.some((a) => a.enabled && a.issue)
                ? null
                : (cents(plan.monthlyAvailable) - savings) / 100,
    };
};

/** Largest-remainder distribution keeps every monthly cent assigned exactly once across pay sources. */
const splitCents = (total: number, weights: number[]): number[] => {
    const sum = weights.reduce((a, b) => a + b, 0);
    if (sum <= 0) return weights.map(() => 0);
    const exact = weights.map((weight) => (total * weight) / sum);
    const result = exact.map(Math.floor);
    const order = exact
        .map((value, index) => ({ index, remainder: value - result[index] }))
        .sort((a, b) => b.remainder - a.remainder || a.index - b.index);
    const spare = total - result.reduce((a, b) => a + b, 0);
    for (let i = 0; i < spare; i++) result[order[i].index]++;

    return result;
};

/** Per-pay set-asides, not payment instructions: existing balances and bank execution are intentionally excluded. */
export const paydayPlan = (
    plan: AllocationPlan,
    incomeId: string,
    payingFromAccountId?: string | null,
): PaydayPlan | null => {
    const incomes = paydayIncomes(plan);
    const combinedFrequency = combinedPaydayFrequency(incomeId);
    const incomeIndex = incomes.findIndex((e) => e.id === incomeId);
    if (!incomes.length || (!combinedFrequency && incomeIndex < 0)) return null;

    // Match the period and receiving account to the chosen individual or combined pay source
    const weights = incomes.map((e) => e.monthlyAmount ?? 0);
    const receivingAccounts = paydayReceivingAccounts(plan);
    const income: PaydayPlan["income"] = combinedFrequency
        ? {
              id: incomeId,
              name: "All sources",
              frequency: combinedFrequency,
              amount:
                  cents(
                      (weights.reduce((sum, amount) => sum + amount, 0) * 12) /
                          ANNUAL_PAYMENTS[combinedFrequency],
                  ) / 100,
              accountId:
                  (
                      receivingAccounts.find(
                          (account) => account.id === payingFromAccountId,
                      ) ?? receivingAccounts[0]
                  )?.id ?? null,
              href: "/income",
          }
        : incomes[incomeIndex];

    const issues: string[] = [];
    let incomplete = plan.incomplete || plan.monthlyUnallocated === null;
    if (incomplete)
        issues.push(
            "Complete the missing amounts or goal links before relying on this plan.",
        );
    if (plan.excludedCurrencies.length)
        issues.push(
            `This transfer plan includes ${plan.currency} only. Other currencies need a separate plan.`,
        );
    if (
        !plan.accounts.some(
            (a) => a.id === income.accountId && a.currency === plan.currency,
        )
    )
        issues.push("Choose the account that receives this income.");
    else if (
        combinedFrequency &&
        incomes.some(
            (entry) =>
                !receivingAccounts.some(
                    (account) => account.id === entry.accountId,
                ),
        )
    )
        issues.push(
            "Some income sources need a receiving account. Set these on your income records.",
        );
    const items: {
        name: string;
        accountId: string | null;
        monthlyCents: number;
        saving: boolean;
        link: RecordLink;
    }[] = [];
    const remaining = splitCents(
        cents(weights.reduce((sum, value) => sum + value, 0)),
        weights,
    );
    const expenses = plan.entries.filter(
        (e) =>
            e.active &&
            e.direction === "expense" &&
            e.currency === plan.currency &&
            e.monthlyAmount !== null &&
            !e.issue,
    );
    const expenseWeights = expenses.map((e) => e.monthlyAmount ?? 0);

    // Reconcile fractional monthly cents once so allocated bills agree with the plan total
    const expenseCents = splitCents(
        cents(expenseWeights.reduce((sum, value) => sum + value, 0)),
        expenseWeights,
    );
    for (const [expenseIndex, expense] of expenses.entries()) {
        const amount = expenseCents[expenseIndex];
        let shares = splitCents(amount, weights);
        if (expense.fundingSourceKey) {
            // Leave an unavailable explicit source unresolved to preserve the selected assignment
            if (!incomes.some((e) => e.id === expense.fundingSourceKey)) {
                incomplete = true;
                issues.push(
                    `${expense.name}: its funding income is unavailable. Reassign it before relying on these totals.`,
                );
                continue;
            }
            shares = incomes.map((e) =>
                e.id === expense.fundingSourceKey ? amount : 0,
            );
        }
        shares.forEach((value, index) => {
            remaining[index] -= value;
        });
        const included = combinedFrequency ? amount : shares[incomeIndex];
        if (included > 0)
            items.push({
                name: expense.name,
                link: recordLink(expense.source, expense.sourceId),
                accountId: expense.accountId,
                monthlyCents: included,
                saving: false,
            });
    }

    // Allocate savings by the capacity left after funding selected expenses
    const capacity = remaining.map((value) => Math.max(0, value));
    const savingWeights = capacity.some((value) => value > 0)
        ? capacity
        : weights;
    for (const allocation of plan.allocations.filter(
        (a) => a.enabled && (a.monthlyAmount ?? 0) > 0,
    )) {
        const amount = combinedFrequency
            ? cents(allocation.monthlyAmount ?? 0)
            : splitCents(cents(allocation.monthlyAmount ?? 0), savingWeights)[
                  incomeIndex
              ];
        if (amount > 0)
            items.push({
                name: allocation.name,
                link: recordLink("allocation", allocation.id),
                accountId: allocation.accountId,
                monthlyCents: amount,
                saving: true,
            });
    }

    // Convert the combined amount once, then distribute rounding across its rows
    const totalMonthly = items.reduce((sum, i) => sum + i.monthlyCents, 0);
    const perPayTotal = Math.round(
        (totalMonthly * 12) / ANNUAL_PAYMENTS[income.frequency],
    );
    const perPay = splitCents(
        perPayTotal,
        items.map((i) => i.monthlyCents),
    );
    const grouped = new Map<string, TransferDestination>();

    // Keep amounts with no destination visible under the unassigned account group
    items.forEach((item, index) => {
        const account = plan.accounts.find(
            (a) => a.id === item.accountId && a.currency === plan.currency,
        );
        const key = account?.id ?? "unassigned";
        const destination = grouped.get(key) ?? {
            accountId: account?.id ?? null,
            links: {
                account: account ? recordLink("account", account.id) : null,
            },
            accountName: account?.name ?? "Needs an account",
            amount: 0,
            expenseAmount: 0,
            savingsAmount: 0,
            items: [],
        };
        const amount = perPay[index] / 100;
        destination.items.push({
            name: item.name,
            amount,
            saving: item.saving,
            link: item.link,
        });
        destination.amount = (cents(destination.amount) + perPay[index]) / 100;
        if (item.saving)
            destination.savingsAmount =
                (cents(destination.savingsAmount) + perPay[index]) / 100;
        else
            destination.expenseAmount =
                (cents(destination.expenseAmount) + perPay[index]) / 100;
        grouped.set(key, destination);
    });
    if (grouped.has("unassigned"))
        issues.push(
            "Some allocations need a payment or savings account. Their amounts remain included below.",
        );

    return {
        income,
        destinations: [...grouped.values()].sort((a, b) => b.amount - a.amount),
        required: perPayTotal / 100,
        unallocated: incomplete
            ? null
            : (cents(income.amount ?? 0) - perPayTotal) / 100,
        issues: [...new Set(issues)],
    };
};
