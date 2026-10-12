import { receiptDate } from "../income/matching";
import type {
    BillConditions,
    BillMatchingRule,
    BillTransaction,
} from "./types";
import { billTransactionKey } from "./types";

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
/** All enabled conditions apply; signed bank expenses are compared in currency major units. */
export function matchesBillConditions(
    rule: BillConditions,
    row: BillTransaction,
) {
    return (
        isBillCharge(row) &&
        row.currency.toUpperCase() === rule.currency &&
        (!rule.merchantId || rule.merchantId === row.merchantId) &&
        (!rule.merchantName ||
            normalise(rule.merchantName) === normalise(row.merchant)) &&
        (rule.amount === null ||
            Math.abs(Math.abs(row.amount ?? 0) - rule.amount) <=
                rule.amountTolerance + 1e-8) &&
        rule.descriptionKeywords.every((word) =>
            normalise(row.description).includes(normalise(word)),
        )
    );
}
/** Stable rule IDs break conflicts; each booked charge belongs to at most one bill. */
export function matchBillTransactions(
    rules: BillMatchingRule[],
    transactions: BillTransaction[],
) {
    const links = new Map<string, BillMatchingRule>();
    const candidates = [...transactions]
        .filter(isBillCharge)
        .sort(
            (a, b) =>
                (receiptDate(a.date) ?? "").localeCompare(
                    receiptDate(b.date) ?? "",
                ) ||
                billTransactionKey(transactionIdentity(a)).localeCompare(
                    billTransactionKey(transactionIdentity(b)),
                ),
        );
    const ordered = rules
        .filter((r) => r.enabled)
        .sort((a, b) => a.id.localeCompare(b.id));
    const previous = new Map<string, string>();
    const seeds = new Map(
        ordered.map((r) => [
            r.id,
            new Set(r.seedTransactions.map(billTransactionKey)),
        ]),
    );
    for (const row of candidates) {
        const key = billTransactionKey(transactionIdentity(row));
        const day = receiptDate(row.date);
        if (!day) continue;
        for (const rule of ordered) {
            if (!matchesBillConditions(rule, row)) continue;
            const seed = seeds.get(rule.id)?.has(key);
            const prior = previous.get(rule.id);
            if (rule.intervalDays !== null && !seed) {
                if (!prior) continue;
                const days = (Date.parse(day) - Date.parse(prior)) / 86400000;
                if (
                    Math.abs(days - rule.intervalDays) >
                    rule.intervalToleranceDays
                )
                    continue;
            }
            links.set(key, rule);
            previous.set(rule.id, day);
            break;
        }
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
    const intervalDays = intervals.length
        ? Math.round(intervals.reduce((a, b) => a + b, 0) / intervals.length)
        : null;
    const tolerance =
        intervalDays === null
            ? 0
            : Math.ceil(
                  Math.max(...intervals.map((v) => Math.abs(v - intervalDays))),
              );
    const validInterval =
        intervalDays !== null &&
        intervalDays <= 730 &&
        tolerance < intervalDays &&
        tolerance <= 60;
    return {
        currency: first.currency.toUpperCase(),
        merchantId: commonId,
        merchantName: commonId ? null : commonName,
        amount,
        amountTolerance,
        intervalDays: validInterval ? intervalDays : null,
        intervalToleranceDays: validInterval ? tolerance : 0,
        descriptionKeywords: words(first.description)
            .filter((w) => rows.every((r) => words(r.description).includes(w)))
            .slice(0, 12),
    };
}
