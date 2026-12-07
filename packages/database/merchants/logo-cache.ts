import "server-only";

import { queryOne, sql } from "../drizzle/query";
import { createDatabaseClient, type DatabaseClient } from "../server";
import type { Tables } from "../types/supabase";

const QUERY_TIMEOUT_MS = 10_000;
const MAX_CACHE_ENTRIES = 32;
const MAX_CACHE_AGE_MS = 60_000;
const MAX_CACHED_CONTENT_LENGTH = 524_290;

type Logo = Pick<
    Tables<"merchant_logo">,
    "content" | "content_type" | "expires_at"
> & { sha512: string };

type MerchantLogoReader = (merchantId: string) => Promise<Logo | null>;

let reader: MerchantLogoReader | undefined;

/**
 * Creates a bounded shared artwork reader for callers that already verified ownership.
 *
 * @param db - The database client for reading verified artwork.
 *
 * @returns A reader that deduplicates concurrent reads and enforces database expiry.
 */
export const createMerchantLogoReader = (
    db: DatabaseClient,
): MerchantLogoReader => {
    const cache = new Map<string, { value: Logo; cachedAt: number }>();
    const running = new Map<string, Promise<Logo | null>>();

    /** Loads an unexpired verified logo and caches it if it fits the process budget. */
    const load = async (merchantId: string): Promise<Logo | null> => {
        const row = await queryOne<{ data: Logo }>(
            db,
            sql`select row_to_json(q) as data from (
                select content,content_type,sha512,expires_at from stash.merchant_logo
                where merchant_id=${merchantId} and sha512 is not null
            ) q`,
            AbortSignal.timeout(QUERY_TIMEOUT_MS),
        ).catch(() => {
            throw new Error("merchant_logo_failed");
        });

        // Retain only small, fresh results and evict the oldest cached key first
        const data = row?.data ?? null;
        if (!freshLogo(data)) return null;
        if (data.content.length <= MAX_CACHED_CONTENT_LENGTH) {
            cache.delete(merchantId);
            while (cache.size >= MAX_CACHE_ENTRIES) {
                const oldest = cache.keys().next().value;
                if (oldest === undefined) break;
                cache.delete(oldest);
            }
            cache.set(merchantId, { value: data, cachedAt: Date.now() });
        }

        return { ...data };
    };

    return async (merchantId: string): Promise<Logo | null> => {
        // Apply both the local eviction window and the database's expiration date
        const cached = cache.get(merchantId);
        if (
            cached &&
            Date.now() - cached.cachedAt < MAX_CACHE_AGE_MS &&
            freshLogo(cached.value)
        ) {
            cache.delete(merchantId);
            cache.set(merchantId, cached);

            return { ...cached.value };
        }
        cache.delete(merchantId);

        // Share pending reads while returning a separate record to each caller
        const pending = running.get(merchantId);
        if (pending)
            return pending.then((value) => (value ? { ...value } : null));
        const request = load(merchantId).finally(() =>
            running.delete(merchantId),
        );
        running.set(merchantId, request);

        return request;
    };
};

/**
 * Reads a verified logo using the process-local artwork cache.
 *
 * @param merchantId - The private merchant identifier after authorization.
 *
 * @returns The unexpired logo or null if the merchant has no verified artwork.
 */
export const readMerchantLogo = async (
    merchantId: string,
): Promise<Logo | null> => {
    reader ??= createMerchantLogoReader(await createDatabaseClient());

    return reader(merchantId);
};

const freshLogo = (value: Logo | null): value is Logo =>
    value !== null &&
    (value.expires_at === "infinity" ||
        Date.parse(value.expires_at) > Date.now());
