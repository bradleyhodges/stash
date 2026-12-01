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
/** Each command commits one transaction. An ambiguous commit is never retried locally. */
export function createStore(
    owner: string,
    execute: (
        owner: string,
        action: string,
        data: ObjectValue,
    ) => Promise<unknown>,
): Store {
    return {
        async call(action, data = {}) {
            try {
                return object(await execute(owner, action, data));
            } catch (error) {
                throw new ConsumerError(
                    error instanceof Error &&
                        error.message === "lease_or_revision_lost"
                        ? "lease_or_revision_lost"
                        : "database_operation_failed",
                    { cause: error },
                );
            }
        },
    };
}
