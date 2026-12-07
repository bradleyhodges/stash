import { ConsumerError, type ObjectValue, object } from "./model.ts";

export interface Store {
    call(
        action:
            | "acquire"
            | "renew"
            | "release"
            | "profile"
            | "cooldown"
            | "enqueue"
            | "next"
            | "commit"
            | "fail"
            | "finish",
        data?: ObjectValue,
    ): Promise<ObjectValue>;
}

/**
 * Create a command store bound to one Redbark worker lease owner.
 *
 * @param owner - The unique owner identity for this invocation.
 * @param execute - Executes one command in its own transaction.
 *
 * @returns The store used to acquire, checkpoint and release work.
 *
 * @remarks An ambiguous commit is passed back to the worker without any local retry.
 */
export const createStore = (
    owner: string,
    execute: (
        owner: string,
        action: string,
        data: ObjectValue,
    ) => Promise<unknown>,
): Store => ({
    call: async (action, data = {}): Promise<ObjectValue> => {
        try {
            return object(await execute(owner, action, data));
        } catch (error) {
            // Keep lease fencing distinct from an uncertain database response
            throw new ConsumerError(
                error instanceof Error &&
                    error.message === "lease_or_revision_lost"
                    ? "lease_or_revision_lost"
                    : "database_operation_failed",
                { cause: error },
            );
        }
    },
});
