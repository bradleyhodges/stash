import { createHash } from "node:crypto";

import type {
    BudgetAssignment,
    PlanAccount,
    SavingsAllocation,
} from "@repo/database/budget/allocation-types";
import { allocateBudget, paydayPlan } from "@repo/database/budget/allocations";
import { composeBudgetPlan } from "@repo/database/budget/compose";
import { budgetPlanCommandSchema } from "@repo/database/budget/schemas";
import { recordLink } from "@repo/database/records/links";
import type { Budget, Goal } from "@repo/database/wealth/types";
import { describe, expect, it } from "vitest";

const testId = (seed: string) =>
    `0${createHash("sha256").update(seed).digest("hex").slice(0, 25).toUpperCase()}`;

const accounts: PlanAccount[] = ["pay", "bills", "savings"].map((id) => ({
    id: testId(id),
    name: id,
    currency: "AUD",
    institution: "Bank",
    type: "SAVINGS",
}));
const item = (
    id: string,
    amount: number,
    direction: Budget["direction"] = "expense",
    frequency: Budget["frequency"] = "month",
): Budget => ({
    id: testId(id),
    name: id,
    amount,
    direction,
    frequency,
    currency: "AUD",
    nextDue: "2026-10-01",
});
const source = (items = [item("salary", 4000, "income"), item("rent", 1200)]) =>
    composeBudgetPlan(
        { budgets: items, employments: [], rentals: [], liabilities: [] },
        "2026-10-09",
    );
const assignment = (
    id: string,
    accountId: string | null = "bills",
    fundingSourceKey: string | null = null,
): BudgetAssignment => ({
    sourceKey: `budget:${testId(id)}`,
    category: "Home",
    merchant: "Supplier",
    accountId: accountId === null ? null : testId(accountId),
    fundingSourceKey,
});
const allocation = (
    overrides: Partial<SavingsAllocation> = {},
): SavingsAllocation => ({
    id: testId("9b128b52-2166-4d24-9c4b-f414e076dfdd"),
    name: "Emergency fund",
    preset: "emergency_fund",
    mode: "fixed",
    amount: 500,
    accountId: testId("savings"),
    goalId: null,
    enabled: true,
    ...overrides,
});
const goal: Goal = {
    id: testId("goal-not-a-uuid"),
    name: "Emergency fund",
    currency: "AUD",
    targetAmount: 5000,
    savedAmount: 4800,
    targetDate: null,
};
function present<T>(value: T | null): T {
    if (value === null) throw new Error("Expected a complete fixture plan");

    return value;
}
const cents = (amount: number) => Math.round(amount * 100);

describe("all-source payday plans", () => {
    const combined = () =>
        allocateBudget(
            source([
                item("salary", 2000, "income", "fortnight"),
                item("rental", 1000, "income"),
                item("rent", 1200),
            ]),
            [
                assignment("salary", "pay"),
                assignment("rental", "bills"),
                assignment("rent", "bills", `budget:${testId("rental")}`),
            ],
            [allocation()],
            accounts,
            [],
        );

    it("combines mixed income cadences and includes explicitly funded bills and savings once", () => {
        const payday = present(paydayPlan(combined(), "all:month"));
        expect(payday.income.amount).toBe(5333.33);
        expect(payday.required).toBe(1700);
        expect(payday.unallocated).toBe(3633.33);
        expect(payday.destinations.map((d) => d.amount)).toEqual([1200, 500]);
    });

    it("converts the combined plan to a fortnight and reconciles every cent", () => {
        const payday = present(paydayPlan(combined(), "all:fortnight"));
        expect(payday.income.amount).toBe(2461.54);
        expect(payday.required).toBe(784.62);
        expect(payday.unallocated).toBe(1676.92);
        expect(
            payday.destinations.reduce((sum, d) => sum + cents(d.amount), 0),
        ).toBe(78462);
    });

    it("keeps missing funding sources visible in combined plans", () => {
        const plan = combined();
        const expense = present(
            plan.entries.find((e) => e.name === "rent") ?? null,
        );
        expense.fundingSourceKey = "budget:gone";
        const payday = present(paydayPlan(plan, "all:month"));
        expect(payday.unallocated).toBeNull();
        expect(payday.issues.join(" ")).toContain(
            "funding income is unavailable",
        );
    });

    it("does not offer totals without eligible income", () => {
        const plan = combined();
        plan.entries = plan.entries.filter((e) => e.direction === "expense");
        expect(paydayPlan(plan, "all:fortnight")).toBeNull();
    });

    it("uses the chosen receiving account without changing the combined amounts", () => {
        const plan = combined();
        const first = present(paydayPlan(plan, "all:month", testId("pay")));
        const second = present(paydayPlan(plan, "all:month", testId("bills")));
        expect(first.income.accountId).toBe(testId("pay"));
        expect(second.income.accountId).toBe(testId("bills"));
        expect(second.destinations).toEqual(first.destinations);
        expect(second.unallocated).toBe(first.unallocated);
        expect(
            paydayPlan(plan, "all:month", "foreign-account")?.income.accountId,
        ).toBe(testId("bills"));
    });
});

describe("connected savings allocations", () => {
    it("exposes source, funding, account and goal identities in the resolved plan", () => {
        const plan = allocateBudget(
            source(),
            [assignment("rent", "bills", `budget:${testId("salary")}`)],
            [allocation({ goalId: goal.id })],
            accounts,
            [goal],
        );
        expect(plan.entries[1]).toMatchObject({
            sourceId: testId("rent"),
            href: `/budget/budget_${testId("rent")}`,
            links: {
                source: recordLink("budget", testId("rent")),
                funding: recordLink("budget", testId("salary")),
                account: recordLink("account", testId("bills")),
            },
        });
        expect(plan.allocations[0]).toMatchObject({
            href: `/budget/allocations/allocation_${allocation().id}`,
            links: {
                account: recordLink("account", testId("savings")),
                goal: recordLink("goal", goal.id),
            },
        });
        const payday = present(paydayPlan(plan, `budget:${testId("salary")}`));
        expect(
            payday.destinations.find((d) => d.accountId === testId("bills")),
        ).toMatchObject({
            links: { account: recordLink("account", testId("bills")) },
            items: [{ link: recordLink("budget", testId("rent")) }],
        });
    });

    it("keeps unavailable destinations unresolved without inventing record links", () => {
        const plan = allocateBudget(
            source(),
            [assignment("rent", "unknown", `budget:${testId("missing")}`)],
            [
                allocation({
                    accountId: testId("unknown"),
                    goalId: testId("missing"),
                }),
            ],
            accounts,
            [goal],
        );
        expect(plan.entries[1].links).toMatchObject({
            account: null,
            funding: null,
        });
        expect(plan.allocations[0].links).toEqual({
            account: null,
            goal: null,
        });
    });
    it("reserves fixed, percentage and remainder savings without counting them as expenses or existing wealth", () => {
        const plan = allocateBudget(
            source(),
            [],
            [
                allocation(),
                allocation({
                    id: testId("percent"),
                    mode: "percent",
                    amount: 10,
                }),
                allocation({
                    id: testId("remainder"),
                    mode: "remainder",
                    amount: 0,
                }),
            ],
            accounts,
            [goal],
        );
        expect(plan.allocations.map((a) => a.monthlyAmount)).toEqual([
            500, 400, 1900,
        ]);
        expect(plan.monthlyExpenses).toBe(1200);
        expect(plan.annualExpenses).toBe(14400);
        expect(plan.monthlySavings).toBe(2800);
        expect(plan.monthlyUnallocated).toBe(0);
        expect(plan.goals[0].savedAmount).toBe(4800);
    });
    it("caps linked contributions and makes goal-reached funds available to the remainder", () => {
        const plan = allocateBudget(
            source(),
            [],
            [
                allocation({ goalId: goal.id }),
                allocation({
                    id: testId("remaining"),
                    mode: "remainder",
                    amount: 0,
                }),
            ],
            accounts,
            [goal],
        );
        expect(plan.allocations.map((a) => a.monthlyAmount)).toEqual([
            200, 2600,
        ]);
        const reached = allocateBudget(
            source(),
            [],
            [allocation({ goalId: goal.id })],
            accounts,
            [{ ...goal, savedAmount: 6000 }],
        );
        expect(reached.allocations[0].monthlyAmount).toBe(0);
        expect(reached.monthlyUnallocated).toBe(2800);
    });
    it("does not turn incomplete source amounts or unavailable goals into disposable income", () => {
        const plan = allocateBudget(
            { ...source(), incomplete: true, monthlyAvailable: null },
            [],
            [allocation()],
            accounts,
            [],
        );
        expect(plan.allocations[0].monthlyAmount).toBeNull();
        expect(plan.monthlyUnallocated).toBeNull();
        for (const goals of [[], [{ ...goal, currency: "USD" }]]) {
            const broken = allocateBudget(
                source(),
                [],
                [allocation({ goalId: goal.id })],
                accounts,
                goals,
            );
            expect(broken.allocations[0].issue).toBeTruthy();
            expect(broken.monthlyUnallocated).toBeNull();
        }
        const paused = allocateBudget(
            source(),
            [],
            [allocation({ enabled: false, goalId: testId("missing") })],
            accounts,
            [],
        );
        expect(paused.monthlySavings).toBe(0);
        expect(paused.monthlyUnallocated).toBe(2800);
    });
    it("shows over-allocation as a shortfall and never creates a negative remainder", () => {
        const plan = allocateBudget(
            source(),
            [],
            [
                allocation({ amount: 3000 }),
                allocation({
                    id: testId("remaining"),
                    mode: "remainder",
                    amount: 0,
                }),
            ],
            accounts,
            [],
        );
        expect(plan.monthlyUnallocated).toBe(-200);
        expect(plan.allocations[1].monthlyAmount).toBe(0);
    });
    it("uses the original receiving accounts for employment and rentals", () => {
        const base = source();
        const entry = base.entries[0];
        base.entries = [
            {
                ...entry,
                id: `employment:${testId("job")}`,
                source: "employment",
            },
            { ...entry, id: `rental:${testId("rent")}`, source: "rental" },
        ];
        const plan = allocateBudget(
            base,
            [
                {
                    ...assignment("salary"),
                    sourceKey: `employment:${testId("job")}`,
                    accountId: testId("wrong"),
                },
            ],
            [],
            accounts,
            [],
            {
                [`employment:${testId("job")}`]: testId("pay"),
                [`rental:${testId("rent")}`]: testId("savings"),
            },
        );
        expect(plan.entries.map((e) => e.accountId)).toEqual([
            testId("pay"),
            testId("savings"),
        ]);
    });
});

describe("payday transfer plan", () => {
    it("groups costs and savings by destination, retaining amounts in the receiving account", () => {
        const plan = allocateBudget(
            source(),
            [assignment("salary", "pay"), assignment("rent", "pay")],
            [allocation()],
            accounts,
            [],
        );
        const payday = paydayPlan(plan, `budget:${testId("salary")}`);
        expect(
            payday?.destinations.map((d) => [d.accountId, d.amount]),
        ).toEqual([
            [testId("pay"), 1200],
            [testId("savings"), 500],
        ]);
        expect(payday?.unallocated).toBe(2300);
        expect(payday?.issues).toEqual([]);
    });
    it("shares commitments across income sources, respecting dedicated funding and remaining savings capacity", () => {
        const base = source([
            item("salary", 4000, "income"),
            item("rental", 2000, "income"),
            item("mortgage", 1800),
            item("living", 1200),
        ]);
        const plan = allocateBudget(
            base,
            [
                assignment("mortgage", "bills", `budget:${testId("rental")}`),
                assignment("living"),
            ],
            [allocation({ mode: "remainder", amount: 0 })],
            accounts,
            [],
        );
        const salary = present(paydayPlan(plan, `budget:${testId("salary")}`));
        const rental = present(paydayPlan(plan, `budget:${testId("rental")}`));
        // Salary funds 800 of shared costs; rent funds 400 + its own 1800, so it has a 200 shortfall.
        expect(
            salary.destinations.find((d) => d.accountId === testId("bills"))
                ?.amount,
        ).toBe(800);
        expect(
            salary.destinations.find((d) => d.accountId === testId("savings"))
                ?.amount,
        ).toBe(3000);
        expect(
            rental.destinations.find((d) => d.accountId === testId("bills"))
                ?.amount,
        ).toBe(2200);
        expect(rental.unallocated).toBe(-200);
        expect(salary.unallocated).toBe(200);
        expect(salary.required + rental.required).toBe(6000);
    });
    it("conserves monthly cents across uneven sources, destinations and savings", () => {
        const base = source([
            item("a", 2000.01, "income"),
            item("b", 1000.02, "income"),
            item("c", 800.03, "income"),
            item("bill", 500.01),
            item("insurance", 30.02),
        ]);
        const plan = allocateBudget(
            base,
            [assignment("bill"), assignment("insurance")],
            [allocation({ amount: 333.33 })],
            accounts,
            [],
        );
        const days = ["a", "b", "c"].map((id) =>
            present(paydayPlan(plan, `budget:${testId(id)}`)),
        );
        expect(days.reduce((sum, p) => sum + cents(p.required), 0)).toBe(86336);
        for (const p of days) {
            expect(
                p.destinations.reduce((sum, d) => sum + cents(d.amount), 0),
            ).toBe(cents(p.required));
            expect(cents(p.required) + cents(present(p.unallocated))).toBe(
                cents(present(p.income.amount)),
            );
        }
    });
    it("converts monthly set-asides into each pay cycle, rather than treating a fortnight as half a month", () => {
        const plan = allocateBudget(
            source([
                item("salary", 3000, "income", "fortnight"),
                item("bill", 1000),
            ]),
            [assignment("bill")],
            [allocation({ amount: 500 })],
            accounts,
            [],
        );
        const payday = present(paydayPlan(plan, `budget:${testId("salary")}`));
        expect(payday.required).toBe(692.31);
        expect(
            payday.destinations.reduce((sum, d) => sum + cents(d.amount), 0),
        ).toBe(69231);
        expect(payday.unallocated).toBe(2307.69);
    });
    it("reconciles fractional monthly cents from annual bills to the summary total", () => {
        const plan = allocateBudget(
            source([
                item("pay", 2000, "income"),
                ...Array.from({ length: 10 }, (_, i) =>
                    item(`annual${i}`, 1, "expense", "year"),
                ),
            ]),
            [],
            [allocation({ mode: "remainder", amount: 0 })],
            accounts,
            [],
        );
        expect(plan.monthlyExpenses).toBe(0.83);
        expect(paydayPlan(plan, `budget:${testId("pay")}`)?.required).toBe(
            2000,
        );
        expect(paydayPlan(plan, `budget:${testId("pay")}`)?.unallocated).toBe(
            0,
        );
    });
    it("includes missing-account amounts and clearly discloses unusable funding sources and currencies", () => {
        const base = { ...source(), excludedCurrencies: ["USD"] };
        const plan = allocateBudget(
            base,
            [assignment("rent", "deleted")],
            [allocation({ accountId: null })],
            accounts,
            [],
        );
        const payday = present(paydayPlan(plan, `budget:${testId("salary")}`));
        expect(payday.destinations[0]).toMatchObject({
            accountId: null,
            amount: 1700,
        });
        expect(payday.issues.join(" ")).toContain("AUD only");
        expect(payday.issues.join(" ")).toContain("receives this income");
        expect(payday.issues.join(" ")).toContain("amounts remain included");
        const orphan = allocateBudget(
            base,
            [assignment("rent", "bills", `budget:${testId("gone")}`)],
            [],
            accounts,
            [],
        );
        expect(
            paydayPlan(orphan, `budget:${testId("salary")}`)?.issues.join(" "),
        ).toContain("funding income is unavailable");
        expect(paydayPlan(plan, `budget:${testId("gone")}`)).toBeNull();
    });
});

describe("allocation command validation", () => {
    const command = {
        action: "allocation.save",
        requestId: "ef46ef06-fb67-4304-9605-1cdd3a23c030",
        allocation: allocation({ goalId: goal.id }),
    };
    it("accepts ULID goal IDs and rejects forged ownership", () => {
        expect(budgetPlanCommandSchema.safeParse(command).success).toBe(true);
        expect(
            budgetPlanCommandSchema.safeParse({ ...command, user: "other" })
                .success,
        ).toBe(false);
    });
    it.each([
        { mode: "percent", amount: 101 },
        { mode: "fixed", amount: -1 },
        { mode: "fixed", amount: 0.001 },
        { mode: "remainder", amount: 1 },
    ])("rejects invalid mode/amount %j", (overrides) => {
        expect(
            budgetPlanCommandSchema.safeParse({
                ...command,
                allocation: { ...command.allocation, ...overrides },
            }).success,
        ).toBe(false);
    });
});
