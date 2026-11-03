import type {
    BillConditions,
    BillMatchingRule,
    BillTransaction,
} from "@repo/shared/budget-matching/types";
import { billTransactionKey } from "@repo/shared/budget-matching/types";
import { receiptDate } from "../income/matching";

const normalise = (s: string) =>
    s.normalize("NFKC").toLocaleLowerCase("en-AU").trim();
export const transactionIdentity = (row: BillTransaction) => ({
    connectionId: row.connectionId,
    accountId: row.accountId,
    transactionId: row.id,
});
export function isBillCharge(row: BillTransaction) {
    return (
        ["posted", "booked"].includes(row.status.toLowerCase()) &&
        !row.isTransfer &&
        row.amount !== null &&
        Number.isFinite(row.amount) &&
        row.amount < 0 &&
        receiptDate(row.date) !== null
    );
}
/** Explicit examples establish ownership; future-charge conditions can be narrower. */
export function isEligibleBillSeed(
    rule: Pick<BillConditions, "currency">,
    row: BillTransaction,
) {
    return isBillCharge(row) && row.currency.toUpperCase() === rule.currency;
}
export function billMerchantNames(
    rule: Pick<BillConditions, "merchantName" | "merchantNames">,
) {
    return [
        ...new Map(
            [rule.merchantName, ...(rule.merchantNames ?? [])]
                .filter((name): name is string => Boolean(name?.trim()))
                .map((name) => [normalise(name), name.trim()]),
        ).values(),
    ];
}
/** All enabled conditions apply; signed bank expenses are compared in currency major units. */
export function matchesBillConditions(
    rule: BillConditions,
    row: BillTransaction,
) {
    const names = billMerchantNames(rule);

    return (
        isEligibleBillSeed(rule, row) &&
        ((!rule.merchantId && !names.length) ||
            (rule.merchantId !== null && rule.merchantId === row.merchantId) ||
            names.some(
                (name) => normalise(name) === normalise(row.merchant),
            )) &&
        (rule.amount === null ||
            Math.abs(Math.abs(row.amount ?? 0) - rule.amount) <=
                rule.amountTolerance + 1e-8) &&
        rule.descriptionKeywords.every((word) =>
            normalise(row.description).includes(normalise(word)),
        )
    );
}
/** Stateful matching consumes chronological pages without retaining the owner's history. */
export function createBillMatcher(rules: BillMatchingRule[]) {
    const active = rules.filter((r) => r.enabled);
    const previous = new Map<string, string>();
    const reserved = new Map<string, BillMatchingRule[]>();
    for (const rule of rules)
        for (const seed of rule.seedTransactions) {
            const key = billTransactionKey(seed);
            reserved.set(key, [...(reserved.get(key) ?? []), rule]);
        }

    return {
        match(row: BillTransaction): BillMatchingRule | null {
            if (!isBillCharge(row)) return null;
            const day = receiptDate(row.date);
            if (!day) return null;
            const explicit = reserved.get(
                billTransactionKey(transactionIdentity(row)),
            );
            const candidates = explicit ?? active;
            const eligible = candidates.filter((rule) => {
                if (!rule.enabled || !isEligibleBillSeed(rule, row))
                    return false;
                if (explicit) return true;
                if (!matchesBillConditions(rule, row)) return false;
                if (rule.intervalDays === null) return true;
                const prior = previous.get(rule.id);

                return (
                    !!prior &&
                    Math.abs(
                        (Date.parse(day) - Date.parse(prior)) / 86400000 -
                            rule.intervalDays,
                    ) <= rule.intervalToleranceDays
                );
            });
            // Explicit ownership is never reassigned, and overlapping automatic rules remain ambiguous.
            if ((explicit && explicit.length !== 1) || eligible.length !== 1)
                return null;
            const rule = eligible[0];
            previous.set(rule.id, day);

            return rule;
        },
    };
}
export function compareBillTransactions(
    a: BillTransaction,
    b: BillTransaction,
) {
    return (
        (receiptDate(a.date) ?? "").localeCompare(receiptDate(b.date) ?? "") ||
        billTransactionKey(transactionIdentity(a)).localeCompare(
            billTransactionKey(transactionIdentity(b)),
        )
    );
}
/** A charge has one verified explicit source or one unambiguous automatic match. */
export function matchBillTransactions(
    rules: BillMatchingRule[],
    transactions: BillTransaction[],
) {
    const matcher = createBillMatcher(rules);
    const links = new Map<string, BillMatchingRule>();
    for (const row of [...transactions].sort(compareBillTransactions)) {
        const rule = matcher.match(row);
        if (rule) links.set(billTransactionKey(transactionIdentity(row)), rule);
    }

    return links;
}
const ignored = new Set([
    "the",
    "and",
    "for",
    "from",
    "with",
    "payment",
    "purchase",
    "debit",
    "card",
    "visa",
    "mastercard",
    "pos",
    "online",
    "direct",
]);
function words(value: string) {
    return [...new Set(normalise(value).match(/\p{L}{3,}/gu) ?? [])].filter(
        (w) => !ignored.has(w),
    );
}
/** Suggestions are editable defaults, derived only from common observed fields. */
export function suggestBillConditions(
    transactions: BillTransaction[],
): BillConditions {
    const rows = transactions.filter(isBillCharge);
    if (
        !rows.length ||
        new Set(rows.map((r) => r.currency.toUpperCase())).size !== 1
    )
        throw new Error("Choose booked expenses in one currency");
    const first = rows[0];
    const commonId =
        first.merchantId && rows.every((r) => r.merchantId === first.merchantId)
            ? first.merchantId
            : null;
    const commonName =
        first.merchant.trim() &&
        rows.every((r) => normalise(r.merchant) === normalise(first.merchant))
            ? first.merchant
            : null;
    const amounts = rows.map((r) => Math.abs(r.amount ?? 0));
    const amount =
        Math.round((Math.min(...amounts) + Math.max(...amounts)) * 50) / 100;
    const amountTolerance =
        Math.ceil(
            Math.max(...amounts.map((a) => Math.abs(a - amount))) * 100 - 1e-8,
        ) / 100;
    const days = [
        ...new Set(rows.flatMap((r) => receiptDate(r.date) ?? [])),
    ].sort();
    const intervals = days
        .slice(1)
        .map((d, i) => (Date.parse(d) - Date.parse(days[i])) / 86400000);
    const observedInterval = intervals.length
        ? Math.round(intervals.reduce((a, b) => a + b, 0) / intervals.length)
        : null;
    const tolerance =
        observedInterval === null
            ? 0
            : Math.ceil(
                  Math.max(
                      ...intervals.map((v) => Math.abs(v - observedInterval)),
                  ),
              );
    // Calendar cadences vary with month lengths and payment processing days.
    const cadence = intervals.length
        ? [
              { minimum: 7, maximum: 7, days: 7, tolerance: 1 },
              { minimum: 14, maximum: 14, days: 14, tolerance: 2 },
              { minimum: 28, maximum: 31, days: 30, tolerance: 3 },
              { minimum: 59, maximum: 62, days: 61, tolerance: 4 },
              { minimum: 89, maximum: 92, days: 91, tolerance: 4 },
              { minimum: 181, maximum: 184, days: 183, tolerance: 4 },
              { minimum: 365, maximum: 366, days: 365, tolerance: 2 },
          ].find((candidate) =>
              intervals.every(
                  (days) =>
                      days >= candidate.minimum && days <= candidate.maximum,
              ),
          )
        : undefined;
    const intervalDays =
        cadence?.days ?? (intervals.length >= 2 ? observedInterval : null);
    const intervalToleranceDays = cadence?.tolerance ?? tolerance;
    const validInterval =
        intervalDays !== null &&
        intervalDays <= 730 &&
        intervalToleranceDays < intervalDays &&
        intervalToleranceDays <= 60;
    const otherDescriptions = rows
        .slice(1)
        .map((row) => new Set(words(row.description)));

    return {
        currency: first.currency.toUpperCase(),
        merchantId: commonId,
        merchantName: commonId ? null : commonName,
        merchantNames:
            commonId || commonName
                ? []
                : billMerchantNames({
                      merchantName: null,
                      merchantNames: rows.map((row) => row.merchant),
                  }).slice(0, 20),
        amount,
        amountTolerance,
        intervalDays: validInterval ? intervalDays : null,
        intervalToleranceDays: validInterval ? intervalToleranceDays : 0,
        descriptionKeywords: words(first.description)
            .filter((word) =>
                otherDescriptions.every((tokens) => tokens.has(word)),
            )
            .slice(0, 12),
    };
}
