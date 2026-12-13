import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

import { budgetPlanCommandSchema } from "@repo/shared/budget/schemas";
import {
    billMatchingCommandSchema,
    billMatchingRuleSchema,
    transactionIdentitySchema,
} from "@repo/shared/budget-matching/schemas";
import {
    type BillMatchingRule,
    type BillTransaction,
    billTransactionKey,
} from "@repo/shared/budget-matching/types";
import {
    createBillMatcher,
    matchBillTransactions,
    matchesBillConditions,
    suggestBillConditions,
    transactionIdentity,
} from "../budget-matching/matcher";

const connectionId = "01ARZ3NDEKTSV4RRFFQ69G5FAV";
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
    id: "01ARZ3NDEKTSV4RRFFQ69G5FAW",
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
assert.equal(
    billMatchingCommandSchema.safeParse({
        action: "suggest",
        transactionIds: [transactionIdentity(seed)],
    }).success,
    true,
    "suggestions accept provider connection ULIDs",
);
assert.equal(
    billMatchingCommandSchema.safeParse({
        action: "rule.save",
        requestId: randomUUID(),
        rule,
    }).success,
    true,
    "saved rule seeds accept provider connection ULIDs",
);
for (const invalid of ["", "x".repeat(201)])
    assert.equal(
        transactionIdentitySchema.safeParse({
            ...transactionIdentity(seed),
            connectionId: invalid,
        }).success,
        false,
        "connection IDs remain nonempty and bounded",
    );
const october = charge("october", "2026-10-01"),
    november = charge("november", "2026-11-01");
const key = (r: BillTransaction) => billTransactionKey(transactionIdentity(r));

const destination = "01ARZ3NDEKTSV4RRFFQ69G5FAY";
const transfer = {
    ...october,
    isTransfer: true,
    transferDestinationAccountId: destination,
};
const fromAccountIds = [connectionId, october.accountId];
const toAccountIds = [connectionId, destination];
const accountRule = {
    ...rule,
    fromAccountIds,
    toAccountIds,
    transfersOnly: true,
};

assert.equal(matchesBillConditions(accountRule, transfer), true);
assert.equal(
    matchesBillConditions(accountRule, { ...transfer, amount: 100 }),
    false,
);
assert.equal(
    matchesBillConditions(accountRule, { ...transfer, amount: -104 }),
    false,
);
assert.equal(
    matchesBillConditions(accountRule, { ...transfer, status: "pending" }),
    false,
);
assert.equal(
    matchesBillConditions(accountRule, { ...transfer, accountId: "different" }),
    false,
);
assert.equal(
    matchesBillConditions(accountRule, {
        ...transfer,
        transferDestinationAccountId: "different",
    }),
    false,
);
assert.equal(
    matchesBillConditions(accountRule, {
        ...transfer,
        transferDestinationAccountId: undefined,
    }),
    false,
);
assert.equal(matchesBillConditions({ ...rule, fromAccountIds }, october), true);
assert.equal(
    matchesBillConditions({ ...rule, fromAccountIds }, transfer),
    true,
);
assert.equal(matchesBillConditions({ ...rule, toAccountIds }, october), false);
assert.equal(matchesBillConditions({ ...rule, toAccountIds }, transfer), true);
assert.equal(matchesBillConditions(rule, transfer), false);

const receipt = { ...october, accountId: destination, amount: 100 };
assert.equal(matchesBillConditions({ ...rule, toAccountIds }, receipt), true);
assert.equal(matchesBillConditions(rule, receipt), false);
assert.equal(
    matchesBillConditions(
        { ...rule, toAccountIds, transfersOnly: true },
        receipt,
    ),
    false,
);
assert.equal(
    matchesBillConditions(
        { ...rule, toAccountIds, fromAccountIds: [destination] },
        receipt,
    ),
    false,
);
assert.equal(
    matchesBillConditions(
        { ...rule, toAccountIds },
        { ...receipt, status: "pending" },
    ),
    false,
);
assert.equal(
    matchesBillConditions(
        { ...rule, toAccountIds },
        { ...receipt, accountId: "different" },
    ),
    false,
);

const scopeOnlyRule = {
    ...rule,
    merchantId: null,
    amount: null,
    amountTolerance: 0,
    descriptionKeywords: [],
};
for (const condition of [
    { transfersOnly: true },
    { fromAccountIds: [connectionId] },
    { toAccountIds: [destination] },
])
    assert.equal(
        billMatchingRuleSchema.safeParse({ ...scopeOnlyRule, ...condition })
            .success,
        true,
    );
assert.equal(
    billMatchingRuleSchema.safeParse({ ...scopeOnlyRule, fromAccountIds: [] })
        .success,
    false,
);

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
const competitor = {
    ...rule,
    id: "01ARZ3NDEKTSV4RRFFQ69G5FAX",
    sourceKey: "budget:other",
    intervalDays: null,
    intervalToleranceDays: 0,
    seedTransactions: [],
};
assert.equal(
    matchBillTransactions([competitor, rule], [seed]).get(key(seed))?.id,
    rule.id,
    "an explicit seed wins over a lower-sorted overlapping rule",
);
assert.equal(
    matchBillTransactions([competitor, rule], [seed, october]).has(
        key(october),
    ),
    false,
    "overlapping automatic destinations remain unlinked",
);
assert.equal(
    matchBillTransactions(
        [
            { ...competitor, seedTransactions: [transactionIdentity(seed)] },
            rule,
        ],
        [seed],
    ).size,
    0,
    "conflicting explicit owners remain unlinked",
);
assert.equal(
    matchBillTransactions([{ ...rule, enabled: false }, competitor], [seed])
        .size,
    0,
    "disabling a seed owner does not silently reassign its charge",
);
assert.equal(
    matchBillTransactions([{ ...rule, enabled: false }], [seed, october]).size,
    0,
);
const suggested = suggestBillConditions([seed, october, november]);
assert.equal(suggested.merchantId, "merchant");
assert.equal(suggested.intervalDays, 30);
assert.equal(suggested.intervalToleranceDays, 3);
const pairSuggestion = suggestBillConditions([seed, october]);
assert.equal(
    matchBillTransactions(
        [{ ...rule, ...pairSuggestion }],
        [seed, october, november],
    ).has(key(november)),
    true,
    "a 30-day example permits the next 31-day calendar month",
);
const shortMonth = charge("february", "2027-02-01"),
    march = charge("march", "2027-03-01");
assert.equal(
    matchBillTransactions(
        [
            {
                ...rule,
                ...pairSuggestion,
                seedTransactions: [transactionIdentity(shortMonth)],
            },
        ],
        [shortMonth, march],
    ).has(key(march)),
    true,
    "monthly defaults also permit 28-day February",
);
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

const streaming = createBillMatcher([
    { ...rule, intervalDays: 1, intervalToleranceDays: 0 },
]);
let last: string | null = null;
for (let index = 0; index < 12000; index++) {
    const day = new Date(Date.parse("2026-09-01") + index * 86400000)
        .toISOString()
        .slice(0, 10);
    const row = index === 0 ? seed : charge(`history-${index}`, day);
    last = streaming.match(row)?.id ?? null;
}
assert.equal(
    last,
    rule.id,
    "interval state survives histories exceeding ten thousand charges",
);

assert.equal(
    suggestBillConditions([
        charge("q1", "2026-01-01"),
        charge("q2", "2026-04-01"),
    ]).intervalToleranceDays,
    4,
    "quarterly suggestions permit calendar variation",
);
assert.equal(
    suggestBillConditions([
        charge("x1", "2026-01-01"),
        charge("x2", "2026-01-21"),
    ]).intervalDays,
    null,
    "one unusual gap does not invent a repeating frequency",
);

const largeItems = Array.from({ length: 500 }, (_, index) => ({
    ...item,
    sourceKey: `budget:bulk-${index + 500}`,
    category: `Category ${index + 10500}`,
    budget: { ...item.budget, id: `bulk-${index + 500}` },
}));
const largeDraft = {
    ...command,
    items: largeItems,
    itemOrder: Array.from(
        { length: 1000 },
        (_, index) => `budget:bulk-${index}`,
    ),
    categoryOrder: Array.from(
        { length: 11000 },
        (_, index) => `Category ${index}`,
    ),
};
assert.equal(
    budgetPlanCommandSchema.safeParse(largeDraft).success,
    true,
    "a bounded maximum-size draft retains all edited items and categories",
);
assert.equal(
    budgetPlanCommandSchema.safeParse({
        ...largeDraft,
        itemOrder: largeDraft.itemOrder.slice(0, -1),
    }).success,
    false,
    "the final edited item still needs a saved order entry",
);
assert.equal(
    budgetPlanCommandSchema.safeParse({
        ...largeDraft,
        categoryOrder: largeDraft.categoryOrder.slice(0, -1),
    }).success,
    false,
    "the final edited category still needs a saved order entry",
);

assert.deepEqual(
    suggestBillConditions([
        charge("words-one", "2026-01-01", {
            description: "CAFÉ internet monthly service account alpha",
        }),
        charge("words-two", "2026-02-01", {
            description: "café INTERNET monthly service account alphabet",
        }),
    ]).descriptionKeywords,
    ["café", "internet", "monthly", "service", "account"],
    "shared keywords retain Unicode normalization, first-description order and whole-token matching",
);
