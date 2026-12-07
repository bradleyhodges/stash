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

const ULID_PATTERN = /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/;
const ULID_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

const SOURCE_KINDS = ["budget", "employment", "rental", "liability"] as const;

export type ResourceKind = (typeof RESOURCE_KINDS)[number];

export type PublicId<K extends ResourceKind = ResourceKind> = `${K}_${string}`;

export const ulidSchema = z.string().regex(ULID_PATTERN, "Use a valid ULID");

export class IdentifierError extends Error {
    constructor(kind: ResourceKind) {
        super(`Use a valid ${kind} identifier`);
        this.name = "IdentifierError";
    }
}

/**
 * Extracts a storage ULID from a public identifier of the expected resource kind.
 *
 * @param kind - The resource namespace required for this input.
 * @param value - The prefixed public identifier.
 *
 * @returns The underlying ULID without the resource prefix.
 *
 * @throws {IdentifierError} If the identifier lacks the expected prefix or a valid ULID.
 */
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

/**
 * Converts a storage ULID to a public identifier, preserving valid prefixed references.
 *
 * @param kind - The resource namespace to apply.
 * @param value - A raw ULID or an already-prefixed identifier for that resource.
 *
 * @returns The ULID with exactly one resource prefix.
 *
 * @throws {IdentifierError} If the identifier is malformed or belongs to another resource kind.
 */
export const toPublicId = <K extends ResourceKind>(
    kind: K,
    value: string,
): PublicId<K> => {
    // Nested serializers may receive an already-prefixed identifier
    if (typeof value === "string" && value.startsWith(`${kind}_`)) {
        fromPublicId(kind, value);

        return value as PublicId<K>;
    }

    if (!ULID_PATTERN.test(value)) throw new IdentifierError(kind);

    return `${kind}_${value}`;
};

/**
 * Adapts resource identifier validation to a form-friendly Zod issue.
 *
 * @param kind - The resource namespace required by the schema.
 *
 * @returns A string schema that accepts public IDs for the supplied kind.
 */
export const publicIdSchema = <K extends ResourceKind>(kind: K): z.ZodString =>
    z.string().refine((value) => {
        try {
            fromPublicId(kind, value);

            return true;
        } catch {
            return false;
        }
    }, `Use a valid ${kind} identifier`);

/**
 * Creates a prefixed ULID that unsaved batch items can reference before persistence.
 *
 * @param kind - The resource namespace for the new record.
 *
 * @returns A public identifier with a timestamp and an 80-bit random suffix.
 */
export const createPublicId = <K extends ResourceKind>(
    kind: K,
): PublicId<K> => {
    // Encode the millisecond timestamp in the ten-character ULID prefix
    let timestamp = BigInt(Date.now());
    let time = "";
    for (let i = 0; i < 10; i++) {
        time = ULID_ALPHABET[Number(timestamp & 31n)] + time;
        timestamp >>= 5n;
    }

    // Encode ten random bytes into the remaining sixteen Crockford Base32 characters
    const bytes = globalThis.crypto.getRandomValues(new Uint8Array(10));
    let random = 0n;
    for (const byte of bytes) random = (random << 8n) | BigInt(byte);
    let suffix = "";
    for (let i = 0; i < 16; i++) {
        suffix = ULID_ALPHABET[Number(random & 31n)] + suffix;
        random >>= 5n;
    }

    return toPublicId(kind, time + suffix);
};

/**
 * Converts a persisted budget source key into its public representation.
 *
 * @param value - A source kind and ULID separated by a colon.
 *
 * @returns The source kind and its prefixed public ID, separated by a colon.
 *
 * @throws {Error} If the source kind or identifier is invalid.
 */
export const publicSourceKey = (value: string): string => {
    const { kind, id } = sourceParts(value);

    return `${kind}:${toPublicId(kind, id)}`;
};

/**
 * Validates and unwraps a public budget source key for persistence.
 *
 * @param value - A source kind and public identifier separated by a colon.
 *
 * @returns The source kind and its raw ULID, separated by a colon.
 *
 * @throws {Error} If the source kind or identifier is invalid.
 */
export const privateSourceKey = (value: string): string => {
    const { kind, id } = sourceParts(value);

    return `${kind}:${fromPublicId(kind, id)}`;
};

/**
 * Splits a budget source key before its resource-specific identifier is validated.
 *
 * @param value - The source key supplied to a budget workflow.
 *
 * @returns The supported source kind and identifier segment.
 *
 * @throws {Error} If the key has the wrong number of segments or an unsupported kind.
 */
const sourceParts = (
    value: string,
): { kind: (typeof SOURCE_KINDS)[number]; id: string } => {
    const parts = value.split(":");
    const kind = SOURCE_KINDS.find((candidate) => candidate === parts[0]);
    if (!kind || parts.length !== 2)
        throw new Error("Use a valid budget source");

    return { kind, id: parts[1] };
};
