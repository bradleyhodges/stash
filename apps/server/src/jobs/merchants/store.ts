import { EnrichmentError } from "./providers.ts";
import type { Store } from "./worker.ts";

/**
 * Bind merchant enrichment commands to an invocation's lease owner.
 *
 * @param owner - The worker's lease identity.
 * @param execute - Executes one durable command.
 *
 * @returns The command store used by the enrichment stages.
 *
 * @remarks An uncertain write is handed back to the worker for lease-based recovery.
 */
export const createStore = (
    owner: string,
    execute: (
        owner: string,
        action: string,
        data: Record<string, unknown>,
    ) => Promise<unknown>,
): Store => ({
    call: async (action, data = {}): Promise<unknown> => {
        try {
            return await execute(owner, action, data);
        } catch (error) {
            // Keep expected catalogue and quota deferrals separate from uncertain writes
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
                throw new EnrichmentError("provider_insufficient_quota", true, {
                    cause: error,
                });
            throw new EnrichmentError(
                error instanceof Error && error.message === "lease_lost"
                    ? "database_lease_lost"
                    : "database_operation_failed",
                true,
                { cause: error },
            );
        }
    },
});
