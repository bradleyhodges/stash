import type { Input, OperationId } from "@repo/redbark/types";

const CREDENTIAL_FIELD =
    /^(secret|signing_secret|start_token|access_token|refresh_token|api_key|authorization|password)$/i;

export type ReadOperation = Extract<
    OperationId,
    `get_${string}` | `list_${string}`
>;
export type ObjectValue = Record<string, unknown>;

export interface Window {
    from: string;
    to: string;
}

export interface Job {
    key: string;
    operation: ReadOperation;
    input: Input<ReadOperation>;
    kind: string;
    scope: string;
    reconcile: boolean;
    priority: number;
}

interface TaskState {
    page?: string;
    visited?: string[];
    windows?: Window[];
}

export interface Task {
    id: string;
    cycle_id: string;
    spec: Job;
    state: TaskState;
    revision: number;
    attempts: number;
    pages: number;
}

interface CacheRecord {
    id: string;
    payload: ObjectValue;
}

export interface PageCommit {
    records: CacheRecord[];
    children: Job[];
    state: TaskState;
    complete: boolean;
}

export class ConsumerError extends Error {
    readonly code: string;

    constructor(code: string, options?: ErrorOptions) {
        super(`Redbark consumer: ${code}`, options);
        this.code = code;
    }
}

/** Validate a provider object before inspecting its fields. */
export const object = (value: unknown): ObjectValue => {
    if (!value || typeof value !== "object" || Array.isArray(value))
        throw new ConsumerError("invalid_payload");

    return value as ObjectValue;
};

/** Require a nonempty identifier or cursor from provider data. */
export const text = (value: unknown): string => {
    if (typeof value !== "string" || !value)
        throw new ConsumerError("invalid_identifier");

    return value;
};

/**
 * Remove credential values recursively before caching provider data.
 *
 * @param value - The provider payload, including any embedded event fields.
 *
 * @returns The same structure with credential values replaced by null.
 */
export const sanitize = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(sanitize);

    if (value !== null && typeof value === "object")
        return Object.fromEntries(
            Object.entries(value).map(([key, child]) => [
                key,
                CREDENTIAL_FIELD.test(key) ? null : sanitize(child),
            ]),
        );

    return value;
};
