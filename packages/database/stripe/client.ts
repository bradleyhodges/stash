import { z } from "zod/v4";
import { isRestrictedKey } from "./credentials.ts";

const STRIPE_API_VERSION = "2026-09-30.endive";
const STRIPE_REQUEST_TIMEOUT_MS = 12_000;
const STRIPE_MAX_RESPONSE_BYTES = 2_097_152;
const STRIPE_PAGE_LIMIT = 100;

const identifierSchema = z.string().min(1).max(255);
const minorUnitsSchema = z.number().int().safe();
const sourceSchema = z.object({
    id: identifierSchema,
    charge: z
        .union([identifierSchema, z.object({ id: identifierSchema })])
        .nullish(),
    customer: z
        .union([identifierSchema, z.object({ id: identifierSchema })])
        .nullish(),
    metadata: z
        .record(z.string().max(40), z.string().max(500))
        .refine((value) => Object.keys(value).length <= 50)
        .optional(),
    description: z.string().max(5000).nullable().optional(),
});
const transactionSchema = z
    .object({
        id: identifierSchema,
        amount: minorUnitsSchema,
        fee: minorUnitsSchema,
        net: minorUnitsSchema,
        created: minorUnitsSchema.nonnegative().max(253402300799),
        currency: z.string().regex(/^[a-z]{3}$/),
        status: z.enum(["pending", "available"]),
        type: z.string().min(1).max(100),
        reporting_category: z.string().min(1).max(100),
        description: z.string().max(5000).nullable(),
        source: z.union([identifierSchema, sourceSchema]).nullable(),
    })
    .refine(
        (row) => row.amount - row.fee === row.net,
        "Unbalanced Stripe transaction",
    );

export interface StripeCacheRow {
    id: string;
    date: string;
    amount: number;
    fee: number;
    net: number;
    currency: string;
    status: "pending" | "available";
    type: string;
    reporting_category: string;
    description: string;
    source_id: string | null;
    related_source_id?: string | null;
    customer_id: string | null;
    metadata: Record<string, string>;
}

type StripeReader = {
    account(
        signal?: AbortSignal,
    ): Promise<{ id: string; name: string; livemode: boolean }>;
    list(
        from: number,
        until: number,
        cursor: string | null,
        signal?: AbortSignal,
    ): Promise<{
        rows: StripeCacheRow[];
        cursor: string | null;
        complete: boolean;
    }>;
    transaction(id: string, signal?: AbortSignal): Promise<StripeCacheRow>;
};

export class StripeReadError extends Error {
    readonly code:
        | "stripe_credentials"
        | "stripe_permissions"
        | "stripe_rate_limited"
        | "stripe_unavailable"
        | "stripe_invalid_response";

    constructor(code: StripeReadError["code"]) {
        super(code);
        this.code = code;
    }
}

/** Create a read-only client that sends the restricted key only to Stripe's fixed API host. */
export const createStripeReader = (
    key: string,
    fetcher: typeof fetch = fetch,
): StripeReader => {
    if (!isRestrictedKey(key)) throw new StripeReadError("stripe_credentials");

    /** Fetch a Stripe resource with a fixed origin, timeout, and safe error codes. */
    const get = async (
        path: string,
        params: URLSearchParams,
        signal?: AbortSignal,
    ): Promise<unknown> => {
        const abort = AbortSignal.any([
            AbortSignal.timeout(STRIPE_REQUEST_TIMEOUT_MS),
            ...(signal ? [signal] : []),
        ]);
        const response = await fetcher(
            `https://api.stripe.com/v1/${path}?${params}`,
            {
                method: "GET",
                redirect: "error",
                cache: "no-store",
                signal: abort,
                headers: {
                    Authorization: `Bearer ${key}`,
                    "Stripe-Version": STRIPE_API_VERSION,
                },
            },
        ).catch(() => {
            throw new StripeReadError("stripe_unavailable");
        });
        if (!response.ok) {
            await response.body?.cancel();
            throw new StripeReadError(
                response.status === 401
                    ? "stripe_credentials"
                    : response.status === 403
                      ? "stripe_permissions"
                      : response.status === 429
                        ? "stripe_rate_limited"
                        : "stripe_unavailable",
            );
        }

        return boundedJson(response);
    };

    return {
        /** Read the verified account name and derive the mode from the restricted key. */
        account: async (signal?: AbortSignal) => {
            const parsed = z
                .object({
                    id: z.string().regex(/^acct_[A-Za-z0-9]+$/),
                    business_profile: z
                        .object({ name: z.string().nullable() })
                        .nullable()
                        .optional(),
                })
                .safeParse(await get("account", new URLSearchParams(), signal));
            if (!parsed.success)
                throw new StripeReadError("stripe_invalid_response");

            return {
                id: parsed.data.id,
                name: (
                    parsed.data.business_profile?.name || "Stripe account"
                ).slice(0, 160),
                livemode: key.startsWith("rk_live_"),
            };
        },
        /** Page through balance transactions in the cursor's fixed creation window. */
        list: async (
            from: number,
            until: number,
            cursor: string | null,
            signal?: AbortSignal,
        ) => {
            if (
                ![from, until].every(Number.isSafeInteger) ||
                from < 0 ||
                until < from ||
                (cursor !== null && !/^txn_[A-Za-z0-9]+$/.test(cursor))
            )
                throw new Error("invalid_stripe_cursor");
            const params = new URLSearchParams({
                limit: String(STRIPE_PAGE_LIMIT),
                "created[gte]": String(from),
                "created[lte]": String(until),
                "expand[]": "data.source",
            });
            if (cursor) params.set("starting_after", cursor);
            const parsed = z
                .object({
                    data: z.array(transactionSchema).max(STRIPE_PAGE_LIMIT),
                    has_more: z.boolean(),
                })
                .safeParse(await get("balance_transactions", params, signal));
            if (
                !parsed.success ||
                (parsed.data.has_more && parsed.data.data.length === 0)
            )
                throw new StripeReadError("stripe_invalid_response");

            // Duplicate IDs would make the next cursor ambiguous
            const rows = parsed.data.data.map(shape);
            if (new Set(rows.map((row) => row.id)).size !== rows.length)
                throw new StripeReadError("stripe_invalid_response");

            return {
                rows,
                cursor: parsed.data.has_more ? (rows.at(-1)?.id ?? null) : null,
                complete: !parsed.data.has_more,
            };
        },
        /** Refresh one transaction and its bounded source attribution fields. */
        transaction: async (id: string, signal?: AbortSignal) => {
            if (!/^txn_[A-Za-z0-9]+$/.test(id))
                throw new Error("invalid_stripe_transaction");
            const parsed = transactionSchema.safeParse(
                await get(
                    `balance_transactions/${id}`,
                    new URLSearchParams({ "expand[]": "source" }),
                    signal,
                ),
            );
            if (!parsed.success)
                throw new StripeReadError("stripe_invalid_response");

            return shape(parsed.data);
        },
    };
};

/** Retain attribution fields without persisting full charges, payment methods, or billing details. */
const shape = (row: z.infer<typeof transactionSchema>): StripeCacheRow => {
    const expanded = typeof row.source === "object" ? row.source : null;

    return {
        id: row.id,
        date: new Date(row.created * 1000).toISOString(),
        amount: row.amount,
        fee: row.fee,
        net: row.net,
        currency: row.currency.toUpperCase(),
        status: row.status,
        type: row.type,
        reporting_category: row.reporting_category,
        description: (row.description || expanded?.description || "").slice(
            0,
            1000,
        ),
        source_id:
            expanded?.id ??
            (typeof row.source === "string" ? row.source : null),
        related_source_id:
            typeof expanded?.charge === "string"
                ? expanded.charge
                : (expanded?.charge?.id ?? null),
        customer_id:
            typeof expanded?.customer === "string"
                ? expanded.customer
                : (expanded?.customer?.id ?? null),
        metadata: expanded?.metadata ?? {},
    };
};

/** Read a size-limited Stripe response and release the stream lock even when parsing fails. */
const boundedJson = async (response: Response): Promise<unknown> => {
    const reader = response.body?.getReader();
    if (!reader) throw new StripeReadError("stripe_invalid_response");
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
        while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            size += value.byteLength;
            if (size > STRIPE_MAX_RESPONSE_BYTES)
                throw new StripeReadError("stripe_invalid_response");
            chunks.push(value);
        }

        return JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
    } catch {
        await reader.cancel().catch(() => undefined);
        throw new StripeReadError("stripe_invalid_response");
    } finally {
        reader.releaseLock();
    }
};
