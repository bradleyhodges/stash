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

/** Identify a planned request across discovery retries with SHA-512. */
export const job = <K extends ReadOperation>(
    operation: K,
    input: Input<K>,
    kind: string,
    scope = "",
    reconcile = true,
    priority = 30,
): Job => {
    const key = createHash("sha512")
        .update(JSON.stringify([operation, input, kind, scope]))
        .digest("hex");

    return { key, operation, input, kind, scope, reconcile, priority };
};

/** Root inventory includes every independently enumerable API resource family. */
export function roots(): Job[] {
    return [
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
        // Directories may silently omit unavailable providers: absence is not deletion.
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
}

function bankingStart(startedAt: string): string {
    // Redbark enforces an elapsed-day horizon. Calendar years add leap days
    // and caused every banking scan to fail with from_too_old. Leave a day
    // of headroom for queued work and clock differences.
    const historyMs = (7 * 365 - 1) * 86_400_000;

    return new Date(Date.parse(startedAt) - historyMs).toISOString();
}

/** Discover account-specific feeds, sync/rule children, event details and destination hierarchies. */
export function children(
    spec: Job,
    rows: ObjectValue[],
    startedAt: string,
): Job[] {
    startedAt = providerDate(startedAt);
    const result: Job[] = [];
    for (const row of rows) {
        if (spec.operation === "list_accounts") {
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
            // Plaid's directory is search-only. Discover the connected institution by name.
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
}

/** Only explicitly required scopes are skipped; write implies read, as Redbark documents. */
export function hasScope(profile: Account, required: string): boolean {
    if (required === "none" || profile.key === null) return true;
    const scopes: readonly string[] = profile.key.scopes;

    return (
        scopes.includes(required) ||
        (required.endsWith(":read") &&
            scopes.includes(required.replace(":read", ":write")))
    );
}
