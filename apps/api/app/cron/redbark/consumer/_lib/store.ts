import type { Database, Json } from "@repo/database/types/supabase";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ConsumerError, type ObjectValue, object } from "./model.ts";

export type ConsumerDatabase = Database;
export interface Store {
    call(
        action:
            | "acquire"
            | "release"
            | "enqueue"
            | "next"
            | "commit"
            | "fail"
            | "finish",
        data?: ObjectValue,
    ): Promise<ObjectValue>;
}

/** Each RPC is one transaction. Never retry an ambiguous commit locally; revision fencing protects replay. */
export function createStore(
    db: SupabaseClient<ConsumerDatabase>,
    owner: string,
): Store {
    return {
        async call(action, data = {}) {
            try {
                const { data: result, error } = await db
                    .rpc("redbark_consumer", {
                        p_action: action,
                        p_owner: owner,
                        p_data: JSON.parse(JSON.stringify(data)) as Json,
                    })
                    .abortSignal(AbortSignal.timeout(15_000));
                if (error)
                    throw new ConsumerError(
                        error.code === "55000"
                            ? "lease_or_revision_lost"
                            : "database_operation_failed",
                    );
                return object(result);
            } catch (error) {
                if (error instanceof ConsumerError) throw error;
                // A transport rejection can follow a committed transaction.
                throw new ConsumerError("database_operation_failed");
            }
        },
    };
}
