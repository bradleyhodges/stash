import type {
    IncomeCurrencyTotal,
    IncomeReceipt,
    IncomeRule,
    IncomeSource,
    IncomeTarget,
} from "@repo/shared/income/types";
import { z } from "zod/v4";
import { decimalUnits } from "../decimal";

const RECEIPT_DECIMAL_SCALE = 4;
const RECEIPT_UNITS_PER_MAJOR_UNIT = 10_000;
const DEFAULT_RECEIPT_TIME_ZONE = "Australia/Perth";

export type ReceiptCandidate = Omit<
    IncomeReceipt,
    "classification" | "target" | "targetName" | "matchingRuleIds"
> & { providerAccount: string; relatedSource?: IncomeSource };

export interface TargetDetails {
    currency: string;
    account: string | null;
    name: string | null;
    matchFrom?: string;
    matchThrough?: string;
}

/** Keep destination types in the identity so different records can share an ID. */
export const targetKey = (type: string, id: string): string =>
    JSON.stringify([type, id]);
/** Include the provider connection and bank account in the receipt identity. */
export const sourceKey = (s: IncomeSource): string =>
    JSON.stringify([
        s.provider,
        s.connectionId,
        s.provider === "bank" ? s.accountId : "",
        s.transactionId,
    ]);
/** Require matching currency and any configured bank account for an income target. */
export const acceptsTarget = (
    target: IncomeTarget,
    receipt: ReceiptCandidate,
    targets: Map<string, TargetDetails>,
): boolean => {
    if (target.type === "transfer" || target.type === "ignore") return true;
    const details = targets.get(targetKey(target.type, target.id));

    return (
        !!details &&
        details.currency === receipt.currency &&
        (receipt.source.provider === "stripe" ||
            details.account === null ||
            details.account === receipt.source.accountId)
    );
};

/** Match a receipt against the rule's provider scope and selected field. */
export const matchesRule = (
    rule: IncomeRule,
    receipt: ReceiptCandidate,
): boolean => {
    if (
        !rule.enabled ||
        rule.provider !== receipt.source.provider ||
        (rule.connectionId &&
            rule.connectionId !== receipt.source.connectionId) ||
        (rule.accountId && rule.accountId !== receipt.providerAccount)
    )
        return false;
    if (rule.field === "customerId") return receipt.customerId === rule.pattern;
    const value =
        rule.field === "description"
            ? receipt.description.toLowerCase()
            : receipt.metadata[rule.metadataKey ?? ""];
    const pattern =
        rule.field === "description"
            ? rule.pattern.toLowerCase()
            : rule.pattern;

    return (
        value !== undefined &&
        (rule.match === "contains"
            ? value.includes(pattern)
            : (rule.field === "description" ? value.trim() : value) === pattern)
    );
};

/** Use rental term dates for automatic matches while allowing manual arrears assignments. */
const acceptsRuleDate = (
    target: IncomeTarget,
    receipt: ReceiptCandidate,
    targets: Map<string, TargetDetails>,
): boolean => {
    if (target.type !== "rental") return true;
    const details = targets.get(targetKey(target.type, target.id));

    return (
        (!details?.matchFrom || receipt.date >= details.matchFrom) &&
        (!details?.matchThrough || receipt.date <= details.matchThrough)
    );
};

/** Prefer a valid manual assignment and mark multiple automatic matches as ambiguous. */
export const classifyReceipt = (
    candidate: ReceiptCandidate,
    rules: IncomeRule[],
    assignments: Map<string, IncomeTarget>,
    targets: Map<string, TargetDetails>,
): IncomeReceipt => {
    // Apply every rule first so the result exposes all conflicting matches
    const matches = rules
        .filter(
            (r) =>
                acceptsTarget(r.target, candidate, targets) &&
                acceptsRuleDate(r.target, candidate, targets) &&
                matchesRule(r, candidate),
        )
        .sort((a, b) => (a.id < b.id ? -1 : 1));
    // A manual choice takes precedence only while its destination accepts the receipt
    const assigned = assignments.get(sourceKey(candidate.source));
    const manual =
        assigned && acceptsTarget(assigned, candidate, targets)
            ? assigned
            : null;
    const target = manual ?? (matches.length === 1 ? matches[0].target : null);
    const { providerAccount, relatedSource, ...receipt } = candidate;

    return {
        ...receipt,
        target,
        targetName:
            target && "id" in target
                ? (targets.get(targetKey(target.type, target.id))?.name ?? null)
                : null,
        matchingRuleIds: matches.map((r) => r.id),
        classification:
            manual?.type === "ignore"
                ? "ignored"
                : manual?.type === "transfer"
                  ? "transfer"
                  : manual
                    ? "manual"
                    : matches.length > 1
                      ? "ambiguous"
                      : target?.type === "transfer"
                        ? "transfer"
                        : target
                          ? "automatic"
                          : "unassigned",
    };
};

/** Aggregate receipt totals by currency using integer units at four decimal places. */
export const receiptTotals = (
    receipts: IncomeReceipt[],
): IncomeCurrencyTotal[] => {
    const totals = new Map<
        string,
        {
            received: bigint;
            refunds: bigint;
            fees: bigint;
            net: bigint;
            count: number;
            unassigned: number;
            ambiguous: number;
            unavailable: number;
        }
    >();
    for (const r of receipts) {
        if (r.classification === "ignored" || r.classification === "transfer")
            continue;
        const t = totals.get(r.currency) ?? {
            received: 0n,
            refunds: 0n,
            fees: 0n,
            net: 0n,
            count: 0,
            unassigned: 0,
            ambiguous: 0,
            unavailable: 0,
        };
        const amount = decimalUnits(r.amount ?? 0, RECEIPT_DECIMAL_SCALE);
        const fee = decimalUnits(r.fee ?? 0, RECEIPT_DECIMAL_SCALE);

        t.received += r.kind === "income" ? amount : 0n;
        t.refunds -= r.kind === "refund" ? amount : 0n;
        t.fees += fee - (r.kind === "fee" ? amount : 0n);
        t.net += decimalUnits(r.net ?? 0, RECEIPT_DECIMAL_SCALE);
        t.count++;
        t.unassigned += Number(r.classification === "unassigned");
        t.ambiguous += Number(r.classification === "ambiguous");
        t.unavailable += Number(
            r.amount === null || r.fee === null || r.net === null,
        );
        totals.set(r.currency, t);
    }

    return [...totals]
        .sort(([a], [b]) => (a < b ? -1 : 1))
        .map(([currency, t]) => ({
            ...t,
            currency,
            received: Number(t.received) / RECEIPT_UNITS_PER_MAJOR_UNIT,
            refunds: Number(t.refunds) / RECEIPT_UNITS_PER_MAJOR_UNIT,
            fees: Number(t.fees) / RECEIPT_UNITS_PER_MAJOR_UNIT,
            net: Number(t.net) / RECEIPT_UNITS_PER_MAJOR_UNIT,
        }));
};

/** Interpret calendar dates and explicitly zoned provider timestamps in the configured timezone. */
export const receiptDate = (
    value: string | null,
    timezone = DEFAULT_RECEIPT_TIME_ZONE,
): string | null => {
    if (!value) return null;
    if (z.iso.date().safeParse(value).success) return value;
    if (
        !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/.test(
            value,
        ) ||
        !z.iso.date().safeParse(value.slice(0, 10)).success ||
        !Number.isFinite(Date.parse(value))
    )
        return null;
    const parts = new Intl.DateTimeFormat("en", {
        timeZone: timezone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
    }).formatToParts(new Date(value));
    const part = (type: string) => parts.find((p) => p.type === type)?.value;

    return `${part("year")}-${part("month")}-${part("day")}`;
};
