import type { Database, Json } from "@repo/database/types/supabase";
import type { SupabaseClient } from "@supabase/supabase-js";
import { EnrichmentError } from "./providers.ts";
import type { Store } from "./worker.ts";

export function createStore(
    db: SupabaseClient<Database>,
    owner: string,
): Store {
    return {
        async call(action, data = {}) {
            try {
                const { data: result, error } = await db
                    .rpc("merchant_enrichment", {
                        p_action: action,
                        p_owner: owner,
                        p_data: JSON.parse(JSON.stringify(data)) as Json,
                    })
                    .abortSignal(AbortSignal.timeout(15_000));
                if (error) {
                    console.error(
                        "Failed to create merchant enrichment store:",
                        error,
                    );
                    throw new EnrichmentError(
                        error.message === "lease_lost"
                            ? "database_lease_lost"
                            : /^\w{5}$/.test(error.code)
                              ? `database_${error.code}`
                              : "database_operation_failed",
                        true,
                    );
                }
                return result;
            } catch (error) {
                if (error instanceof EnrichmentError) throw error;
                // Ambiguous writes are recovered through the lease, never retried locally.
                throw new EnrichmentError("database_operation_failed", true);
            }
        },
    };
}
