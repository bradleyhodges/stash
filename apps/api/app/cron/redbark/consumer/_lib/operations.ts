import type { ReadOperation } from "./model.ts";

/** Read-only allowlist. No refresh, run, reauthorize or other upstream mutations. */
export const operations = {
    list_connections: ["/connections", "connections:read", "cheap"],
    list_consents: ["/consents", "connections:read", "cheap"],
    list_accounts: ["/accounts", "data:read", "cheap"],
    list_api_keys: ["/api_keys", "keys:write", "cheap"],
    list_categories: ["/categories", "categories:read", "cheap"],
    list_provider_categories: ["/provider_categories", "data:read", "cheap"],
    list_syncs: ["/syncs", "syncs:read", "cheap"],
    list_destinations: ["/destinations", "destinations:read", "cheap"],
    list_rulesets: ["/rulesets", "rules:read", "cheap"],
    list_event_destinations: ["/event_destinations", "events:write", "cheap"],
    list_events: ["/events", "events:read", "cheap"],
    list_institutions: ["/institutions", "connections:read", "cheap"],
    get_account_balance: ["/accounts/{account}/balance", "data:read", "mid"],
    get_account_details: ["/accounts/{account}/details", "data:read", "mid"],
    list_transactions: ["/transactions", "data:read", "heavy"],
    list_holdings: ["/holdings", "data:read", "heavy"],
    list_trades: ["/trades", "data:read", "heavy"],
    list_sync_runs: ["/syncs/{id}/runs", "syncs:read", "cheap"],
    list_sync_category_mappings: [
        "/syncs/{id}/category_mappings",
        "syncs:read",
        "cheap",
    ],
    list_ruleset_rules: ["/rulesets/{id}/rules", "rules:read", "cheap"],
    list_destination_resources: [
        "/destinations/{id}/resources",
        "destinations:read",
        "mid",
    ],
    get_event: ["/events/{id}", "events:read", "cheap"],
    get_link_session: ["/link_sessions/{id}", "connections:write", "cheap"],
    get_destination_link: [
        "/destination_links/{id}",
        "destinations:write",
        "cheap",
    ],
} as const satisfies Partial<
    Record<ReadOperation, readonly [string, string, string]>
>;
