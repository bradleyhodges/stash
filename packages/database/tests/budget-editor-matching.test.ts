import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { budgetPlanCommandSchema } from "../budget/schemas";
import {
    matchBillTransactions,
    matchesBillConditions,
    suggestBillConditions,
    transactionIdentity,
} from "../budget-matching/matcher";
import { billMatchingRuleSchema } from "../budget-matching/schemas";
import {
    type BillMatchingRule,
    type BillTransaction,
    billTransactionKey,
} from "../budget-matching/types";

const connectionId = randomUUID();
const charge = (
    id: string,
    date: string,
    overrides: Partial<BillTransaction> = {},
): BillTransaction => ({
    id,
    connectionId,
    accountId: "account",
    date,
    description: "Acme internet monthly payment",
    merchant: "Acme",
    merchantId: "merchant",
    amount: -100,
    currency: "AUD",
    status: "posted",
    isTransfer: false,
    ...overrides,
});
const seed = charge("seed", "2026-09-01");
const rule: BillMatchingRule = {
    id: "00000000-0000-4000-8000-000000000001",
    sourceKey: "budget:internet",
    name: "Internet",
    enabled: true,
    currency: "AUD",
    merchantId: "merchant",
    merchantName: null,
    amount: 100,
    amountTolerance: 2,
    intervalDays: 30,
    intervalToleranceDays: 2,
    descriptionKeywords: ["internet"],
    seedTransactions: [transactionIdentity(seed)],
};
const october = charge("october", "2026-10-01"),
    november = charge("november", "2026-11-01");
const key = (r: BillTransaction) => billTransactionKey(transactionIdentity(r));
assert.equal(matchBillTransactions([rule], [november, seed, october]).size, 3);
assert.equal(
    matchBillTransactions([rule], [october]).size,
    0,
    "frequency requires an observed seed",
);
for (const overrides of [
    { currency: "USD" },
    { status: "pending" },
    { amount: 100 },
    { isTransfer: true },
    { merchantId: "different" },
    { description: "Acme petrol" },
    { amount: -103 },
])
    assert.equal(
        matchesBillConditions(rule, charge("bad", "2026-10-01", overrides)),
        false,
    );
assert.equal(
    matchBillTransactions(
        [rule],
        [seed, charge("early", "2026-09-05"), october],
    ).has(key(october)),
    true,
    "nonqualifying dates never reset the prior charge",
);
assert.equal(
    matchBillTransactions(
        [{ ...rule, id: "00000000-0000-4000-8000-000000000002" }, rule],
        [seed, october],
    ).get(key(october))?.id,
    rule.id,
    "conflicts are deterministic",
);
assert.equal(
    matchBillTransactions([{ ...rule, enabled: false }], [seed, october]).size,
    0,
);
const suggested = suggestBillConditions([seed, october, november]);
assert.equal(suggested.merchantId, "merchant");
assert.equal(suggested.intervalDays, 31);
assert.equal(suggested.intervalToleranceDays, 1);
assert.deepEqual(suggested.descriptionKeywords, [
    "acme",
    "internet",
    "monthly",
]);
assert.equal(
    suggestBillConditions([
        seed,
        { ...october, merchant: "Other", merchantId: "other" },
    ]).merchantId,
    null,
);
assert.equal(
    suggestBillConditions([
        seed,
        { ...october, merchant: "Other", merchantId: "other" },
    ]).merchantName,
    null,
);
assert.equal(
    billMatchingRuleSchema.safeParse({
        ...rule,
        merchantId: null,
        amount: null,
        amountTolerance: 0,
        descriptionKeywords: [],
    }).success,
    false,
);
assert.equal(
    billMatchingRuleSchema.safeParse({ ...rule, amountTolerance: 100 }).success,
    false,
);
assert.equal(
    billMatchingRuleSchema.safeParse({ ...rule, seedTransactions: [] }).success,
    false,
);
const item = {
    sourceKey: "budget:manual",
    category: "Bills",
    merchant: "",
    accountId: null,
    fundingSourceKey: null,
    priority: "flexible",
    budget: {
        id: "manual",
        name: "Bill",
        direction: "expense",
        amount: 0,
        currency: "AUD",
        frequency: "month",
        nextDue: "2026-10-01",
    },
};
const command = {
    action: "items.save",
    requestId: randomUUID(),
    expectedRevision: "initial",
    items: [item],
    categoryOrder: ["Bills"],
    itemOrder: [item.sourceKey],
};
assert.equal(budgetPlanCommandSchema.safeParse(command).success, true);
assert.equal(
    budgetPlanCommandSchema.safeParse({ ...command, items: [item, item] })
        .success,
    false,
);
assert.equal(
    budgetPlanCommandSchema.safeParse({
        ...command,
        items: [{ ...item, sourceKey: "liability:manual" }],
    }).success,
    false,
);
assert.equal(
    budgetPlanCommandSchema.safeParse({ ...command, itemOrder: [] }).success,
    false,
);
assert.equal(
    budgetPlanCommandSchema.safeParse({
        ...command,
        items: [{ ...item, budget: { ...item.budget, amount: 1.001 } }],
    }).success,
    false,
);
for (let i = 0; i < 100; i++) {
    const amount = 1 + Math.round(Math.random() * 100000) / 100;
    const r = {
        ...rule,
        intervalDays: null,
        intervalToleranceDays: 0,
        amount,
        amountTolerance: 0,
    };
    assert.equal(
        matchesBillConditions(
            r,
            charge(String(i), "2026-10-01", { amount: -amount }),
        ),
        true,
    );
    assert.equal(
        matchesBillConditions(
            r,
            charge(String(i), "2026-10-01", { amount: -amount - 0.01 }),
        ),
        false,
    );
}
console.log(
    "Budget editor schema, suggestions and deterministic matcher checks passed",
);
