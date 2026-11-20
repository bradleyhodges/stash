import { EnrichmentError } from "./providers.ts";
import type { Store } from "./worker.ts";

/** Ambiguous writes recover through the durable lease, never a local retry. */
export function createStore(
    owner: string,
    execute: (
        owner: string,
        action: string,
        data: Record<string, unknown>,
    ) => Promise<unknown>,
): Store {
    return {
        async call(action, data = {}) {
            try {
                return await execute(owner, action, data);
            } catch (error) {
                if (
                    error instanceof Error &&
                    error.message === "merchant_rules_pending"
                )
                    throw new EnrichmentError("merchant_rules_pending", false, {
                        cause: error,
                    });
                if (
                    error instanceof Error &&
                    error.message === "provider_insufficient_quota"
                )
                    throw new EnrichmentError(
                        "provider_insufficient_quota",
                        true,
                        { cause: error },
                    );
                throw new EnrichmentError(
                    error instanceof Error && error.message === "lease_lost"
                        ? "database_lease_lost"
                        : "database_operation_failed",
                    true,
                    { cause: error },
                );
            }
        },
    };
}
