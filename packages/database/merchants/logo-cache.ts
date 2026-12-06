import "server-only";

import { queryOne, sql } from "../drizzle/query";
import { createDatabaseClient, type DatabaseClient } from "../server";
import type { Tables } from "../types/supabase";

type Logo = Pick<
    Tables<"merchant_logo">,
    "content" | "content_type" | "expires_at"
> & { sha512: string };
const freshLogo = (value: Logo | null): value is Logo =>
    value !== null &&
    (value.expires_at === "infinity" ||
        Date.parse(value.expires_at) > Date.now());

/** Cache only shared artwork. Authentication and ownership must be checked before every read. */
export function createMerchantLogoReader(db: DatabaseClient) {
    const cache = new Map<string, { value: Logo; cachedAt: number }>();
    const running = new Map<string, Promise<Logo | null>>();
    const load = async (merchantId: string): Promise<Logo | null> => {
        const row = await queryOne<{ data: Logo }>(
            db,
            sql`select row_to_json(q) as data from (
                select content,content_type,sha512,expires_at from stash.merchant_logo
                where merchant_id=${merchantId} and sha512 is not null
            ) q`,
            AbortSignal.timeout(10_000),
        ).catch(() => {
            throw new Error("merchant_logo_failed");
        });
        const data = row?.data ?? null;
        if (!freshLogo(data)) return null;
        if (data.content.length <= 524_290) {
            cache.delete(merchantId);
            while (cache.size >= 32) {
                const oldest = cache.keys().next().value;
                if (oldest === undefined) break;
                cache.delete(oldest);
            }
            cache.set(merchantId, { value: data, cachedAt: Date.now() });
        }

        return { ...data };
    };

    return async (merchantId: string): Promise<Logo | null> => {
        const cached = cache.get(merchantId);
        if (
            cached &&
            Date.now() - cached.cachedAt < 60_000 &&
            freshLogo(cached.value)
        ) {
            cache.delete(merchantId);
            cache.set(merchantId, cached);

            return { ...cached.value };
        }
        cache.delete(merchantId);
        const pending = running.get(merchantId);
        if (pending)
            return pending.then((value) => (value ? { ...value } : null));
        const request = load(merchantId).finally(() =>
            running.delete(merchantId),
        );
        running.set(merchantId, request);

        return request;
    };
}
let reader: ReturnType<typeof createMerchantLogoReader> | undefined;
/** Process-local bounded artwork cache; database expiry remains authoritative. */
export async function readMerchantLogo(merchantId: string) {
    reader ??= createMerchantLogoReader(await createDatabaseClient());

    return reader(merchantId);
}
