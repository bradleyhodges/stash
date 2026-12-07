import type { ResponseMetadata } from "@repo/redbark";
import type { Input } from "@repo/redbark/types";
import { providerDate } from "./dates.ts";
import {
    ConsumerError,
    type Job,
    type ObjectValue,
    object,
    type PageCommit,
    type ReadOperation,
    sanitize,
    type Task,
    text,
    type Window,
} from "./model.ts";
import { children } from "./planner.ts";

const MAX_TASK_PAGES = 10_000;
const HISTORY_OPERATIONS = ["list_transactions", "list_trades"];
const ACCOUNT_BOUND_KINDS = [
    "transaction",
    "holding",
    "trade",
    "balance",
    "account_details",
];

/**
 * Recreate a request from its durable job and current checkpoint.
 *
 * @param task - The persisted request specification and pagination state.
 *
 * @returns The provider input including the active window and opaque cursor.
 */
export const requestInput = (task: Task): Input<ReadOperation> => {
    const input = structuredClone(task.spec.input) as {
        path?: Record<string, string>;
        query?: Record<string, unknown>;
    };
    const window = task.state.windows?.[0];
    if (window) input.query = { ...input.query, ...window };
    if (task.state.page)
        input.query = { ...input.query, page: task.state.page };

    // Normalize dates on retry as older checkpoints can contain PostgreSQL timestamp text
    if (HISTORY_OPERATIONS.includes(task.spec.operation)) {
        for (const key of ["from", "to"]) {
            const value = input.query?.[key];
            if (typeof value === "string" && input.query)
                input.query[key] = providerDate(value);
        }
    }

    return input;
};

/**
 * Extract a cursor from a continuation link for the same resource.
 *
 * @param value - The untrusted continuation URL from Redbark.
 * @param expectedUrl - The original operation's fixed origin and path.
 *
 * @returns The opaque cursor, or undefined when no continuation was supplied.
 *
 * @throws {ConsumerError} If the link targets another resource or has no cursor.
 */
export const nextToken = (
    value: unknown,
    expectedUrl: URL,
): string | undefined => {
    if (value === null) return undefined;

    // Reuse the original request filters and treat the link only as a cursor source
    const next = new URL(text(value), expectedUrl);
    if (
        next.origin !== expectedUrl.origin ||
        next.pathname !== expectedUrl.pathname ||
        next.username ||
        next.password ||
        next.hash
    )
        throw new ConsumerError("unsafe_pagination_url");

    return text(next.searchParams.get("page"));
};

/**
 * Split a truncated scan into later and earlier inclusive windows.
 *
 * @param window - The active transaction history range.
 *
 * @returns Two windows with a common midpoint that cache upserts deduplicate.
 *
 * @throws {ConsumerError} If the boundaries cannot be split further.
 */
export const splitWindow = (window: Window): Window[] => {
    const from = Date.parse(window.from);
    const to = Date.parse(window.to);
    if (!Number.isFinite(from) || !Number.isFinite(to) || to - from < 2)
        throw new ConsumerError("unsplittable_truncated_window");

    const middle = new Date(Math.floor(from + (to - from) / 2)).toISOString();

    return [
        { from: middle, to: window.to },
        { from: window.from, to: middle },
    ];
};

/**
 * Derive the cache identity within the task's ownership boundary.
 *
 * @param row - The provider's resource fields.
 * @param spec - The requested resource type and scope.
 *
 * @returns The single or composite identifier used in cache upserts.
 */
const resourceId = (row: ObjectValue, spec: Job): string => {
    if (ACCOUNT_BOUND_KINDS.includes(spec.kind) && row.account !== spec.scope)
        throw new ConsumerError("response_account_mismatch");

    // Use composite keys whenever a provider ID alone is not unique
    if (spec.kind === "category_mapping") return text(row.source);
    if (spec.kind === "provider_category")
        return JSON.stringify([text(row.provider), text(row.key)]);
    if (spec.kind === "institution")
        return JSON.stringify([text(row.provider), text(row.id)]);
    if (spec.kind === "destination_resource")
        return JSON.stringify([
            text(row.type),
            row.parent ?? null,
            text(row.id),
        ]);
    if (spec.kind === "balance" || spec.kind === "account_details")
        return text(row.account);

    return text(row.id);
};

/**
 * Build a checkpoint from one verified page or resource response.
 *
 * @param task - The request and existing pagination checkpoint.
 * @param payload - The untrusted response body.
 * @param metadata - Provider metadata including a truncation indicator.
 * @param expectedUrl - The collection used to validate any continuation link.
 * @param startedAt - The cycle timestamp anchoring child history scans.
 *
 * @returns Sanitized cache records, discovered work and the next checkpoint.
 */
export const pageCommit = (
    task: Task,
    payload: unknown,
    metadata: ResponseMetadata,
    expectedUrl: URL,
    startedAt: string,
): PageCommit => {
    if (task.pages >= MAX_TASK_PAGES)
        throw new ConsumerError("page_budget_exceeded");

    // Validate the envelope and resource types before creating any cache writes
    const response = object(payload);
    const isList = task.spec.operation.startsWith("list_");
    if (isList && (response.object !== "list" || !Array.isArray(response.data)))
        throw new ConsumerError("invalid_list_envelope");
    const rows = (isList ? (response.data as unknown[]) : [response]).map(
        object,
    );
    for (const row of rows) {
        if (
            task.spec.kind !== "category_mapping" &&
            row.object !== task.spec.kind
        )
            throw new ConsumerError("unexpected_resource_type");
        if (task.spec.kind === "balance" && row.freshness === "unavailable")
            throw new ConsumerError("balance_unavailable");
    }

    // Event lists discover detail reads while the remaining resources can be stored directly
    const records =
        task.spec.operation === "list_events"
            ? []
            : rows.map((row) => ({
                  id: resourceId(row, task.spec),
                  payload: object(sanitize(row)),
              }));
    const discovered = children(task.spec, rows, startedAt);
    const query = object((task.spec.input as { query?: unknown }).query ?? {});
    const windows =
        task.state.windows ??
        (task.spec.operation === "list_transactions"
            ? [{ from: text(query.from), to: text(query.to) }]
            : undefined);

    // Split truncated windows without allowing incomplete scans to reconcile deletions
    if (metadata.truncated) {
        if (!windows?.[0])
            throw new ConsumerError("unhandled_provider_truncation");

        return {
            records,
            children: discovered,
            state: {
                windows: [...splitWindow(windows[0]), ...windows.slice(1)],
            },
            complete: false,
        };
    }

    // Persist only opaque cursors and reject a loop before committing its checkpoint
    const page = isList
        ? nextToken(response.next_page_url, expectedUrl)
        : undefined;
    if (page) {
        const visited = [
            ...(task.state.visited ?? []),
            ...(task.state.page ? [task.state.page] : []),
        ];
        if (visited.includes(page)) throw new ConsumerError("pagination_loop");

        return {
            records,
            children: discovered,
            state: { ...(windows ? { windows } : {}), page, visited },
            complete: false,
        };
    }

    const remaining = windows?.slice(1);

    return {
        records,
        children: discovered,
        state: remaining?.length ? { windows: remaining } : {},
        complete: !remaining?.length,
    };
};
