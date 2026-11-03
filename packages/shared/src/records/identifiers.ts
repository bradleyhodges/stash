import { z } from "zod/v4";

export const RESOURCE_KINDS = [
    "account",
    "txn",
    "connection",
    "category",
    "institution",
    "property",
    "vehicle",
    "asset",
    "liability",
    "payment",
    "employment",
    "employer",
    "rental",
    "holding",
    "trade",
    "dividend",
    "valuation",
    "super",
    "contribution",
    "budget",
    "allocation",
    "goal",
    "snapshot",
    "income_rule",
    "rule",
    "matching_rule",
    "merchant",
    "payee",
    "device",
    "notification",
    "audit",
    "annotation",
    "income_assignment",
    "budget_assignment",
    "balance",
    "account_details",
] as const;

export type ResourceKind = (typeof RESOURCE_KINDS)[number];
export type PublicId<K extends ResourceKind = ResourceKind> = `${K}_${string}`;
const ULID_PATTERN = /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/;
export const ulidSchema = z.string().regex(ULID_PATTERN, "Use a valid ULID");

export class IdentifierError extends Error {
    constructor(kind: ResourceKind) {
        super(`Use a valid ${kind} identifier`);
        this.name = "IdentifierError";
    }
}

/** Public inputs must include the expected resource prefix; no legacy-ID fallback. */
export const fromPublicId = <K extends ResourceKind>(
    kind: K,
    value: string,
): string => {
    const prefix = `${kind}_`;
    if (typeof value !== "string" || !value.startsWith(prefix))
        throw new IdentifierError(kind);
    const id = value.slice(prefix.length);
    if (!ULID_PATTERN.test(id)) throw new IdentifierError(kind);

    return id;
};

/** Already-shaped references can pass through nested serializers without double-prefixing. */
export const toPublicId = <K extends ResourceKind>(
    kind: K,
    value: string,
): PublicId<K> => {
    if (typeof value === "string" && value.startsWith(`${kind}_`)) {
        fromPublicId(kind, value);

        return value as PublicId<K>;
    }
    if (!ULID_PATTERN.test(value)) throw new IdentifierError(kind);

    return `${kind}_${value}`;
};

/** Validates a public identifier without exposing parser exceptions to form consumers. */
export const publicIdSchema = <K extends ResourceKind>(kind: K) => {
    return z.string().refine((value) => {
        try {
            fromPublicId(kind, value);

            return true;
        } catch {
            return false;
        }
    }, `Use a valid ${kind} identifier`);
};

const alphabet = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/** Unsaved batch items need stable IDs so ordering and matching rules can reference them. */
export const createPublicId = <K extends ResourceKind>(
    kind: K,
): PublicId<K> => {
    let timestamp = BigInt(Date.now());
    let time = "";
    for (let i = 0; i < 10; i++) {
        time = alphabet[Number(timestamp & 31n)] + time;
        timestamp >>= 5n;
    }
    const bytes = globalThis.crypto.getRandomValues(new Uint8Array(10));
    let random = 0n;
    for (const byte of bytes) random = (random << 8n) | BigInt(byte);
    let suffix = "";
    for (let i = 0; i < 16; i++) {
        suffix = alphabet[Number(random & 31n)] + suffix;
        random >>= 5n;
    }

    return toPublicId(kind, time + suffix);
};

const sourceKinds = ["budget", "employment", "rental", "liability"] as const;
/** Restricts source keys to record kinds accepted by budget workflows. */
const sourceParts = (value: string) => {
    const parts = value.split(":");
    const kind = sourceKinds.find((candidate) => candidate === parts[0]);
    if (!kind || parts.length !== 2)
        throw new Error("Use a valid budget source");

    return { kind, id: parts[1] };
};
/** Converts a persisted budget source key into its public representation. */
export const publicSourceKey = (value: string): string => {
    const { kind, id } = sourceParts(value);

    return `${kind}:${toPublicId(kind, id)}`;
};
/** Validates and unwraps a public budget source key for persistence. */
export const privateSourceKey = (value: string): string => {
    const { kind, id } = sourceParts(value);

    return `${kind}:${fromPublicId(kind, id)}`;
};
