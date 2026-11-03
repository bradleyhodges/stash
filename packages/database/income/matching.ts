import type {
    IncomeCurrencyTotal,
    IncomeReceipt,
    IncomeRule,
    IncomeSource,
    IncomeTarget,
} from "@repo/shared/income/types";
import { z } from "zod/v4";
import { decimalUnits } from "../decimal";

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
export const targetKey = (type: string, id: string) =>
    JSON.stringify([type, id]);
export const sourceKey = (s: IncomeSource) =>
    JSON.stringify([
        s.provider,
        s.connectionId,
        s.provider === "bank" ? s.accountId : "",
        s.transactionId,
    ]);
export function acceptsTarget(
    target: IncomeTarget,
    receipt: ReceiptCandidate,
    targets: Map<string, TargetDetails>,
) {
    if (target.type === "transfer" || target.type === "ignore") return true;
    const details = targets.get(targetKey(target.type, target.id));

    return (
        !!details &&
        details.currency === receipt.currency &&
        (receipt.source.provider === "stripe" ||
            details.account === null ||
            details.account === receipt.source.accountId)
    );
}
export function matchesRule(rule: IncomeRule, receipt: ReceiptCandidate) {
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
}
/** Automatic agreement matching follows dated terms; manual assignments still support late arrears payments. */
function acceptsRuleDate(
    target: IncomeTarget,
    receipt: ReceiptCandidate,
    targets: Map<string, TargetDetails>,
) {
    if (target.type !== "rental") return true;
    const details = targets.get(targetKey(target.type, target.id));

    return (
        (!details?.matchFrom || receipt.date >= details.matchFrom) &&
        (!details?.matchThrough || receipt.date <= details.matchThrough)
    );
}
/** Multiple matching rules remain ambiguous, even when they select the same destination. */
export function classifyReceipt(
    candidate: ReceiptCandidate,
    rules: IncomeRule[],
    assignments: Map<string, IncomeTarget>,
    targets: Map<string, TargetDetails>,
): IncomeReceipt {
    const matches = rules
        .filter(
            (r) =>
                acceptsTarget(r.target, candidate, targets) &&
                acceptsRuleDate(r.target, candidate, targets) &&
                matchesRule(r, candidate),
        )
        .sort((a, b) => (a.id < b.id ? -1 : 1));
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
}
/** Sum at four decimal places, covering all supported bank currencies without floating-point drift. */
export function receiptTotals(
    receipts: IncomeReceipt[],
): IncomeCurrencyTotal[] {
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
        const amount = decimalUnits(r.amount ?? 0, 4),
            fee = decimalUnits(r.fee ?? 0, 4);
        t.received += r.kind === "income" ? amount : 0n;
        t.refunds -= r.kind === "refund" ? amount : 0n;
        t.fees += fee - (r.kind === "fee" ? amount : 0n);
        t.net += decimalUnits(r.net ?? 0, 4);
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
            received: Number(t.received) / 10000,
            refunds: Number(t.refunds) / 10000,
            fees: Number(t.fees) / 10000,
            net: Number(t.net) / 10000,
        }));
}
/** Provider dates are calendar dates or explicitly zoned timestamps; local timestamps are rejected. */
export function receiptDate(
    value: string | null,
    timezone = "Australia/Perth",
): string | null {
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
}
