import "server-only";
import {
    DefaultStatefulContext,
    MemoryStore,
    QueryCache,
} from "@supabase-cache-helpers/postgrest-server";
import { createSupabaseServiceClient, type SupabaseClient } from "../server";
import type { Tables } from "../types/supabase";

type Logo = Pick<
    Tables<"merchant_logo">,
    "content" | "content_type" | "sha256" | "expires_at"
>;

const freshLogo = (value: Logo | null): value is Logo =>
    value !== null && Date.parse(value.expires_at) > Date.now();

/** Cache only shared artwork. Callers must check authentication and ownership before every read. */
export function createMerchantLogoReader(db: SupabaseClient) {
    const cache = new QueryCache(new DefaultStatefulContext(), {
        stores: [new MemoryStore({ persistentMap: new Map(), capacity: 32 })],
        fresh: 60_000,
        stale: 60_000,
    });
    const running = new Map<string, Promise<Logo | null>>();
    const load = async (merchantId: string): Promise<Logo | null> => {
        const query = db
            .from("merchant_logo")
            .select("content,content_type,sha256,expires_at")
            .eq("merchant_id", merchantId)
            .abortSignal(AbortSignal.timeout(10_000))
            .maybeSingle();
        const { data, error } = await cache.query(query, {
            store: (result) =>
                !result.error &&
                freshLogo(result.data) &&
                result.data.content.length <= 524_290,
        });
        if (error) throw new Error("merchant_logo_failed");
        return freshLogo(data) ? { ...data } : null;
    };
    return (merchantId: string): Promise<Logo | null> => {
        const pending = running.get(merchantId);
        if (pending) return pending;
        // PostgREST builders are lazy thenables; share the executed promise, not the builder.
        const request = load(merchantId).finally(() =>
            running.delete(merchantId),
        );
        running.set(merchantId, request);
        return request;
    };
}

let reader: ReturnType<typeof createMerchantLogoReader> | undefined;

/** Process-local bounded cache; expiry and access checks remain independent. */
export async function readMerchantLogo(merchantId: string) {
    if (!reader) {
        const db = await createSupabaseServiceClient();
        reader ??= createMerchantLogoReader(db);
    }
    return reader(merchantId);
}
