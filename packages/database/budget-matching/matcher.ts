import type {
    BillAccountConditions,
    BillConditions,
    BillMatchingRule,
    BillTransaction,
    TransactionIdentity,
} from "@repo/shared/budget-matching/types";
import { billTransactionKey } from "@repo/shared/budget-matching/types";
import { receiptDate } from "../income/matching";

const MILLISECONDS_PER_DAY = 86_400_000;
const AMOUNT_COMPARISON_EPSILON = 1e-8;

const CALENDAR_CADENCES = [
    { minimum: 7, maximum: 7, days: 7, tolerance: 1 },
    { minimum: 14, maximum: 14, days: 14, tolerance: 2 },
    { minimum: 28, maximum: 31, days: 30, tolerance: 3 },
    { minimum: 59, maximum: 62, days: 61, tolerance: 4 },
    { minimum: 89, maximum: 92, days: 91, tolerance: 4 },
    { minimum: 181, maximum: 184, days: 183, tolerance: 4 },
    { minimum: 365, maximum: 366, days: 365, tolerance: 2 },
];

const GENERIC_DESCRIPTION_WORDS = new Set([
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

export const transactionIdentity = (
    row: BillTransaction,
): Pick<
    TransactionIdentity,
    "connectionId" | "accountId" | "transactionId"
> => ({
    connectionId: row.connectionId,
    accountId: row.accountId,
    transactionId: row.id,
});

/** Checks whether a dated, settled bank posting can contribute to a bill payment. */
export const isBookedBillTransaction = (row: BillTransaction): boolean =>
    ["posted", "booked"].includes(row.status.toLowerCase()) &&
    row.amount !== null &&
    Number.isFinite(row.amount) &&
    row.amount !== 0 &&
    receiptDate(row.date) !== null;

const isBookedDebit = (row: BillTransaction): boolean =>
    row.amount !== null && row.amount < 0 && isBookedBillTransaction(row);

/** Ordinary bill charges exclude transactions classified as transfers. */
export const isBillCharge = (row: BillTransaction): boolean =>
    !row.isTransfer && isBookedDebit(row);

/** Payment suggestions can use an ordinary charge or a confirmed transfer debit. */
export const isBillPayment = (row: BillTransaction): boolean =>
    isBookedDebit(row) &&
    (!row.isTransfer || Boolean(row.transferDestinationAccountId));

/** Determines when a rule can use confirmed transfers from the bank cache. */
export const usesBillTransfers = (rule: BillAccountConditions): boolean =>
    Boolean(
        rule.transfersOnly ||
            rule.fromAccountIds?.length ||
            rule.toAccountIds?.length,
    );

/** A receiving-account rule can use the credit alone when it requires no verified sender. */
export const allowsBillReceipts = (rule: BillAccountConditions): boolean =>
    Boolean(rule.toAccountIds?.length) &&
    !rule.transfersOnly &&
    !rule.fromAccountIds?.length;

/**
 * Checks the currency and payment type of a past reference payment.
 *
 * @param rule - The bill currency and account conditions allowed for this rule.
 * @param row - The transaction selected as a past payment.
 *
 * @returns Whether the transaction can establish a payment history for this rule.
 */
export const isEligibleBillSeed = (
    rule: Pick<BillConditions, "currency"> & BillAccountConditions,
    row: BillTransaction,
): boolean => {
    if (row.currency.toUpperCase() !== rule.currency) return false;

    // A destination or transfer-only condition requires a verified receiving account
    if (rule.transfersOnly || rule.toAccountIds?.length)
        return Boolean(row.transferDestinationAccountId) && isBookedDebit(row);

    return rule.fromAccountIds?.length ? isBillPayment(row) : isBillCharge(row);
};

/** Deduplicates aliases by their normalised value and preserves display text. */
export const billMerchantNames = (
    rule: Pick<BillConditions, "merchantName" | "merchantNames">,
): string[] => [
    ...new Map(
        [rule.merchantName, ...(rule.merchantNames ?? [])]
            .filter((name): name is string => Boolean(name?.trim()))
            .map((name) => [normalise(name), name.trim()]),
    ).values(),
];

/**
 * Evaluates every enabled condition for a future payment.
 *
 * @param rule - The payment and account criteria enabled for this bill.
 * @param row - The charge or receiving payment in currency major units.
 *
 * @returns Whether this transaction satisfies the rule before cadence is considered.
 */
export const matchesBillConditions = (
    rule: BillConditions & BillAccountConditions,
    row: BillTransaction,
): boolean => {
    const received = row.amount !== null && row.amount > 0;

    // A posted credit identifies its receiving account without a matching debit
    if (received) {
        if (
            !allowsBillReceipts(rule) ||
            row.currency.toUpperCase() !== rule.currency ||
            !isBookedBillTransaction(row)
        )
            return false;
    } else if (!isEligibleBillSeed(rule, row)) return false;

    const destination = received
        ? row.accountId
        : row.transferDestinationAccountId;

    // Each side accepts any selected account and the two sides apply independently
    if (
        rule.fromAccountIds?.length &&
        !rule.fromAccountIds.includes(row.accountId)
    )
        return false;
    if (
        rule.toAccountIds?.length &&
        (!destination || !rule.toAccountIds.includes(destination))
    )
        return false;

    const names = billMerchantNames(rule);

    return (
        ((!rule.merchantId && !names.length) ||
            (rule.merchantId !== null && rule.merchantId === row.merchantId) ||
            names.some(
                (name) => normalise(name) === normalise(row.merchant),
            )) &&
        (rule.amount === null ||
            Math.abs(Math.abs(row.amount ?? 0) - rule.amount) <=
                rule.amountTolerance + AMOUNT_COMPARISON_EPSILON) &&
        rule.descriptionKeywords.every((word) =>
            normalise(row.description).includes(normalise(word)),
        )
    );
};

type BillMatcher = { match(row: BillTransaction): BillMatchingRule | null };

/**
 * Creates a matcher that can consume chronological pages of charges.
 *
 * @param rules - The owner's matching rules, including reserved examples for disabled rules.
 *
 * @returns A matcher that tracks the last charge date for each rule.
 */
export const createBillMatcher = (rules: BillMatchingRule[]): BillMatcher => {
    const active = rules.filter((r) => r.enabled);
    const previous = new Map<string, string>();
    const reserved = new Map<string, BillMatchingRule[]>();

    // Reserve explicit examples even when the rule that owns one is disabled
    for (const rule of rules)
        for (const seed of rule.seedTransactions) {
            const key = billTransactionKey(seed);
            reserved.set(key, [...(reserved.get(key) ?? []), rule]);
        }

    return {
        match: (row: BillTransaction): BillMatchingRule | null => {
            if (!isBookedBillTransaction(row)) return null;
            const day = receiptDate(row.date);
            if (!day) return null;

            const explicit = reserved.get(
                billTransactionKey(transactionIdentity(row)),
            );
            const candidates = explicit ?? active;
            const eligible = candidates.filter((rule) => {
                if (!rule.enabled) return false;
                if (explicit) return isEligibleBillSeed(rule, row);
                if (!matchesBillConditions(rule, row)) return false;
                if (rule.intervalDays === null) return true;
                const prior = previous.get(rule.id);

                return (
                    !!prior &&
                    Math.abs(
                        (Date.parse(day) - Date.parse(prior)) /
                            MILLISECONDS_PER_DAY -
                            rule.intervalDays,
                    ) <= rule.intervalToleranceDays
                );
            });

            // Assign a charge only when the eligible rule has a unique claim
            if ((explicit && explicit.length !== 1) || eligible.length !== 1)
                return null;

            const rule = eligible[0];
            previous.set(rule.id, day);

            return rule;
        },
    };
};

/** Orders charges chronologically with a stable identity tie break. */
export const compareBillTransactions = (
    a: BillTransaction,
    b: BillTransaction,
): number =>
    (receiptDate(a.date) ?? "").localeCompare(receiptDate(b.date) ?? "") ||
    billTransactionKey(transactionIdentity(a)).localeCompare(
        billTransactionKey(transactionIdentity(b)),
    );

/** A charge has one verified explicit source or one unambiguous automatic match. */
export const matchBillTransactions = (
    rules: BillMatchingRule[],
    transactions: BillTransaction[],
): Map<string, BillMatchingRule> => {
    const matcher = createBillMatcher(rules);
    const links = new Map<string, BillMatchingRule>();

    for (const row of [...transactions].sort(compareBillTransactions)) {
        const rule = matcher.match(row);
        if (rule) links.set(billTransactionKey(transactionIdentity(row)), rule);
    }

    return links;
};

/** Suggestions are editable defaults, derived only from common observed fields. */
export const suggestBillConditions = (
    transactions: BillTransaction[],
): BillConditions => {
    const rows = transactions.filter(isBillPayment);
    if (
        !rows.length ||
        new Set(rows.map((r) => r.currency.toUpperCase())).size !== 1
    )
        throw new Error("Choose booked expenses in one currency");

    // Prefer a shared merchant ID and fall back to a common normalised name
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

    // Centre the amount range between the observed extremes
    const amounts = rows.map((r) => Math.abs(r.amount ?? 0));
    const amount =
        Math.round((Math.min(...amounts) + Math.max(...amounts)) * 50) / 100;
    const amountTolerance =
        Math.ceil(
            Math.max(...amounts.map((a) => Math.abs(a - amount))) * 100 -
                AMOUNT_COMPARISON_EPSILON,
        ) / 100;

    const days = [
        ...new Set(rows.flatMap((r) => receiptDate(r.date) ?? [])),
    ].sort();
    const intervals = days
        .slice(1)
        .map(
            (day, index) =>
                (Date.parse(day) - Date.parse(days[index])) /
                MILLISECONDS_PER_DAY,
        );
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

    // Recognise calendar cadences despite varying month lengths and processing days
    const cadence = intervals.length
        ? CALENDAR_CADENCES.find((candidate) =>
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
};

const normalise = (value: string): string =>
    value.normalize("NFKC").toLocaleLowerCase("en-AU").trim();

/** Extracts distinct descriptive words after removing generic payment terms. */
const words = (value: string): string[] =>
    [...new Set(normalise(value).match(/\p{L}{3,}/gu) ?? [])].filter(
        (word) => !GENERIC_DESCRIPTION_WORDS.has(word),
    );
