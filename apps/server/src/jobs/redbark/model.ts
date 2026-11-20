import type { Input, OperationId } from "@repo/redbark/types";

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
export function object(value: unknown): ObjectValue {
    if (!value || typeof value !== "object" || Array.isArray(value))
        throw new ConsumerError("invalid_payload");

    return value as ObjectValue;
}
export function text(value: unknown): string {
    if (typeof value !== "string" || !value)
        throw new ConsumerError("invalid_identifier");

    return value;
}

/** Credential fields are never persisted, including credentials inside event snapshots. */
export function sanitize(value: unknown): unknown {
    if (Array.isArray(value)) return value.map(sanitize);
    if (value !== null && typeof value === "object") {
        return Object.fromEntries(
            Object.entries(value).map(([key, child]) => [
                key,
                /^(secret|signing_secret|start_token|access_token|refresh_token|api_key|authorization|password)$/i.test(
                    key,
                )
                    ? null
                    : sanitize(child),
            ]),
        );
    }

    return value;
}
