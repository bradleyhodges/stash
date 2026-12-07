import { createHash } from "node:crypto";
import type { Account, Input } from "@repo/redbark/types";
import { providerDate } from "./dates.ts";
import {
    ConsumerError,
    type Job,
    type ObjectValue,
    object,
    type ReadOperation,
    text,
} from "./model.ts";

const BANK_HISTORY_MS = (7 * 365 - 1) * 86_400_000;

/**
 * Identify a planned request consistently across discovery retries.
 *
 * @param operation - The provider read operation.
 * @param input - Its request parameters.
 * @param kind - The cache record type to receive the response.
 * @param scope - The parent resource identifier, when present.
 * @param reconcile - Whether a complete collection can tombstone missing records.
 * @param priority - The task ordering priority in the store.
 *
 * @returns A queue specification with a stable SHA-512 identity.
 */
export const job = <K extends ReadOperation>(
    operation: K,
    input: Input<K>,
    kind: string,
    scope: string = "",
    reconcile: boolean = true,
    priority: number = 30,
): Job => {
    const key = createHash("sha512")
        .update(JSON.stringify([operation, input, kind, scope]))
        .digest("hex");

    return { key, operation, input, kind, scope, reconcile, priority };
};

/**
 * Enumerate the provider resource families that require no discovered parent.
 *
 * @returns The initial work for a new consumer cycle.
 */
export const roots = (): Job[] => [
    job(
        "list_connections",
        { query: { limit: 100, "include[]": ["accounts"] } },
        "connection",
    ),
    job("list_consents", { query: { limit: 100 } }, "consent"),
    job(
        "list_accounts",
        { query: { limit: 100 } },
        "account_item",
        "",
        true,
        10,
    ),
    job("list_api_keys", { query: { limit: 100 } }, "api_key"),
    job("list_categories", { query: { limit: 100 } }, "category"),
    job("list_provider_categories", {}, "provider_category"),
    job(
        "list_syncs",
        { query: { limit: 100, "include[]": ["latest_run"] } },
        "sync",
    ),
    job("list_destinations", { query: { limit: 100 } }, "destination"),
    job("list_rulesets", { query: { limit: 100 } }, "ruleset"),
    job(
        "list_event_destinations",
        { query: { limit: 100 } },
        "event_destination",
    ),
    job("list_events", { query: { limit: 100 } }, "event", "", true, 40),
    // Preserve cached institutions when a provider silently omits directory results
    ...["fiskil", "akahu", "snaptrade"].map((provider) =>
        job(
            "list_institutions",
            { query: { limit: 100, provider } },
            "institution",
            "",
            false,
            60,
        ),
    ),
];

/** Leave one elapsed day of headroom for queue delay and clock differences. */
const bankingStart = (startedAt: string): string =>
    new Date(Date.parse(startedAt) - BANK_HISTORY_MS).toISOString();

/**
 * Discover provider reads that require a parent resource.
 *
 * @param spec - The completed parent request.
 * @param rows - The validated rows returned by that request.
 * @param startedAt - The cycle timestamp used to bound history windows.
 *
 * @returns New account feeds, definitions, detail reads and destination resources.
 */
export const children = (
    spec: Job,
    rows: ObjectValue[],
    startedAt: string,
): Job[] => {
    startedAt = providerDate(startedAt);
    const result: Job[] = [];
    for (const row of rows) {
        if (spec.operation === "list_accounts") {
            // Choose account feeds by account category and provider capabilities
            const id = text(row.id);
            if (row.category === "brokerage") {
                result.push(
                    job(
                        "list_holdings",
                        { query: { account: id, limit: 100 } },
                        "holding",
                        id,
                        true,
                        20,
                    ),
                );
                result.push(
                    job(
                        "list_trades",
                        {
                            query: {
                                account: id,
                                limit: 100,
                                from: "0001-01-01",
                                to: startedAt,
                            },
                        },
                        "trade",
                        id,
                        true,
                        50,
                    ),
                );
            } else if (row.category === "banking") {
                if (row.provider !== "documents") {
                    result.push(
                        job(
                            "get_account_balance",
                            { path: { account: id } },
                            "balance",
                            id,
                            false,
                            15,
                        ),
                    );
                    result.push(
                        job(
                            "get_account_details",
                            { path: { account: id } },
                            "account_details",
                            id,
                            false,
                            20,
                        ),
                    );
                }
                result.push(
                    job(
                        "list_transactions",
                        {
                            query: {
                                account: id,
                                limit: 100,
                                include_pending: "true",
                                from:
                                    row.provider === "documents"
                                        ? "0001-01-01"
                                        : bankingStart(startedAt),
                                to: startedAt,
                            },
                        },
                        "transaction",
                        id,
                        true,
                        50,
                    ),
                );
            } else throw new ConsumerError("unknown_account_category");

            // Discover Plaid institutions by name because that directory requires search
            if (row.provider === "plaid") {
                const name = text(object(row.institution).name).slice(0, 100);
                if (name.length >= 2)
                    result.push(
                        job(
                            "list_institutions",
                            {
                                query: {
                                    provider: "plaid",
                                    q: name,
                                    limit: 100,
                                },
                            },
                            "institution",
                            "",
                            false,
                            60,
                        ),
                    );
            }
        } else if (spec.operation === "list_syncs") {
            const id = text(row.id);
            result.push(
                job(
                    "list_sync_runs",
                    { path: { id }, query: { limit: 100 } },
                    "sync_run",
                    id,
                    true,
                    40,
                ),
            );
            if (row.destination && object(row.destination).type === "ynab")
                result.push(
                    job(
                        "list_sync_category_mappings",
                        { path: { id } },
                        "category_mapping",
                        id,
                    ),
                );
        } else if (spec.operation === "list_rulesets") {
            result.push(
                job(
                    "list_ruleset_rules",
                    { path: { id: text(row.id) } },
                    "rule",
                    text(row.id),
                ),
            );
        } else if (spec.operation === "list_events") {
            result.push(
                job(
                    "get_event",
                    { path: { id: text(row.id) } },
                    "event",
                    "",
                    false,
                    40,
                ),
            );
        } else if (spec.operation === "get_event") {
            const related = object(row.related_object);
            const id = text(related.id);
            if (related.type === "link_session")
                result.push(
                    job(
                        "get_link_session",
                        { path: { id } },
                        "link_session",
                        "",
                        false,
                        45,
                    ),
                );
            if (related.type === "destination_link")
                result.push(
                    job(
                        "get_destination_link",
                        { path: { id } },
                        "destination_link",
                        "",
                        false,
                        45,
                    ),
                );
        } else if (spec.operation === "list_destinations") {
            const id = text(row.id);
            const type = {
                sheets: "spreadsheet",
                notion: "database",
                airtable: "base",
                ynab: "budget",
            }[text(row.type)] as
                | "spreadsheet"
                | "database"
                | "base"
                | "budget"
                | undefined;
            if (type)
                result.push(
                    job(
                        "list_destination_resources",
                        { path: { id }, query: { type } },
                        "destination_resource",
                        id,
                        true,
                        35,
                    ),
                );
        } else if (spec.operation === "list_destination_resources") {
            const types =
                row.type === "spreadsheet"
                    ? ["sheet" as const]
                    : row.type === "base"
                      ? ["table" as const]
                      : row.type === "budget"
                        ? ["account" as const, "category" as const]
                        : [];
            for (const type of types)
                result.push(
                    job(
                        "list_destination_resources",
                        {
                            path: { id: spec.scope },
                            query: { type, parent: text(row.id) },
                        },
                        "destination_resource",
                        spec.scope,
                        true,
                        35,
                    ),
                );
        }
    }

    return result;
};

/**
 * Check whether the configured credential can read an operation.
 *
 * @param profile - The provider account and any explicit key scopes.
 * @param required - The operation's required scope.
 *
 * @returns Whether the scope is granted, including read access implied by write access.
 */
export const hasScope = (profile: Account, required: string): boolean => {
    if (required === "none" || profile.key === null) return true;

    const scopes: readonly string[] = profile.key.scopes;

    return (
        scopes.includes(required) ||
        (required.endsWith(":read") &&
            scopes.includes(required.replace(":read", ":write")))
    );
};
