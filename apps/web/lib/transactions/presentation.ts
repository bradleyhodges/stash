import { recordLink } from "@repo/database/records/links";

import type { Transaction } from "./types";

export interface TransferAccount {
    id: string;
    connectionId: string;
    name: string;
    number: string | null;
    logo: string | null;
}
export interface TransferRecord {
    id: string;
    connectionId: string;
    accountId: string;
    date: string | null;
    amount: number | null;
    currency: string;
    description: string;
    reference: string | null;
}
export const transactionKey = (
    row: Pick<TransferRecord, "id" | "connectionId" | "accountId">,
) => JSON.stringify([row.connectionId, row.accountId, row.id]);

/** Only reuse provider references with a numeric identifier, never an amount alone. */
function matchingReference(a: TransferRecord, b: TransferRecord) {
    const token = (row: TransferRecord) =>
        /\bTRANSFER\s+(\d{6,})\b/i.exec(row.description)?.[1];
    if (token(a) && token(a) === token(b)) return true;
    const left = a.reference?.trim(),
        right = b.reference?.trim();

    return (
        !!left &&
        !!right &&
        Math.min(left.length, right.length) >= 8 &&
        /\d{6}/.test(left) &&
        (left.startsWith(right) || right.startsWith(left))
    );
}

/** Require a unique, reciprocal pair across the full date window, including other pages. */
export function transferCounterpart(
    row: TransferRecord,
    records: TransferRecord[],
    accounts: TransferAccount[],
) {
    const belongs = (r: TransferRecord) =>
        accounts.some(
            (a) => a.id === r.accountId && a.connectionId === r.connectionId,
        );
    const candidates = (source: TransferRecord) =>
        records.filter(
            (other) =>
                belongs(other) &&
                (other.accountId !== source.accountId ||
                    other.connectionId !== source.connectionId) &&
                source.amount !== null &&
                source.amount !== 0 &&
                other.amount === -source.amount &&
                other.currency === source.currency &&
                !!source.date &&
                !!other.date &&
                Math.abs(Date.parse(source.date) - Date.parse(other.date)) <=
                    3 * 86400000 &&
                matchingReference(source, other),
        );
    const matches = candidates(row);
    if (matches.length === 1 && candidates(matches[0]).length === 1) {
        return (
            accounts.find(
                (a) =>
                    a.id === matches[0].accountId &&
                    a.connectionId === matches[0].connectionId,
            ) ?? null
        );
    }
    const marker = row.amount !== null && row.amount > 0 ? "FROM" : "TO";
    const number = new RegExp(`\\b${marker}\\s+(\\d[\\d -]{5,})`, "i")
        .exec(row.description)?.[1]
        .replace(/\D/g, "");
    if (!number || number.length < 6) return null;
    const named = accounts.filter(
        (a) =>
            (a.id !== row.accountId || a.connectionId !== row.connectionId) &&
            a.number &&
            a.number.replace(/[ -]/g, "") === number,
    );

    return named.length === 1 ? named[0] : null;
}

export function transferPresentation(
    row: Pick<Transaction, "amount" | "accountName">,
    counterpart: TransferAccount | null,
    own: TransferAccount | undefined,
): NonNullable<Transaction["presentation"]> {
    const outgoing = row.amount !== null && row.amount < 0;
    const source = outgoing ? own : counterpart;
    const destination = counterpart ?? (outgoing ? own : undefined);
    const prefix = outgoing && counterpart ? "Transfer to" : "Transfer from";

    return {
        label: outgoing
            ? counterpart
                ? `Transfer to ${counterpart.name}`
                : `Transfer from ${row.accountName}`
            : counterpart
              ? `Transfer from ${counterpart.name}`
              : "Transfer received",
        kind: "transfer",
        logo: source?.logo ?? null,
        ...(destination && {
            link: {
                prefix,
                name: counterpart?.name ?? row.accountName,
                logo: destination.logo,
                ...recordLink("account", destination.id),
            },
        }),
    };
}

/** Only trusted image protocols are returned to the browser. No remote image proxying. */
export function safeLogo(value: string | null): string | null {
    if (!value) return null;
    try {
        const url = new URL(value);

        return url.protocol === "https:" && !url.username && !url.password
            ? url.href
            : null;
    } catch {
        return null;
    }
}
