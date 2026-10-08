// Generated from spec/openapi.json. Run pnpm generate; do not edit.
import { RedbarkTransport, type RequestArgs } from "./transport.ts";
/** Full Redbark v2 API. Credentials are supplied explicitly and never read at import time. */
export class RedbarkClient extends RedbarkTransport {
    /** Retrieve the account. The account behind the credential: plan, entitlements, usage, plan fit, billing details and timezone. API key calls also include the key and its scopes; OAuth calls return key as null. */
    getMe(...args: RequestArgs<"get_me">) {
        return this.request("get_me", ...args);
    }
    /** List API keys. Every API key on the account, most recently created first. Secrets are never included; a secret is only ever returned once, on creation or rotation. */
    listApiKeys(...args: RequestArgs<"list_api_keys">) {
        return this.request("list_api_keys", ...args);
    }
    /** Create an API key. Creates a restricted key. Scopes are required and must be a subset of the calling key's scopes. The secret is returned once, in this response only. */
    createApiKey(...args: RequestArgs<"create_api_key">) {
        return this.request("create_api_key", ...args);
    }
    /** Retrieve an API key. Retrieves one API key by id. The secret is never included; it is shown only once, on creation or rotation. */
    getApiKey(...args: RequestArgs<"get_api_key">) {
        return this.request("get_api_key", ...args);
    }
    /** Update an API key. Rename or change metadata. Scopes are immutable after creation; rotate or create a new key instead. */
    updateApiKey(...args: RequestArgs<"update_api_key">) {
        return this.request("update_api_key", ...args);
    }
    /** Revoke an API key. Revokes the key immediately; it stops authenticating right away. Revoking an already-revoked key is a no-op. */
    revokeApiKey(...args: RequestArgs<"revoke_api_key">) {
        return this.request("revoke_api_key", ...args);
    }
    /** Rotate an API key. Mints a replacement with the same name, scopes, allowlist and expiry and returns its secret once. The old key keeps working until the grace period ends (max 7 days). Optional JSON body `{ "grace": "7d" }`. */
    rotateApiKey(...args: RequestArgs<"rotate_api_key">) {
        return this.request("rotate_api_key", ...args);
    }
    /** List connections. Bank and brokerage connections on the account, newest first. Filter by `status` (repeat with `status[]=` for several) or `provider`. */
    listConnections(...args: RequestArgs<"list_connections">) {
        return this.request("list_connections", ...args);
    }
    /** Retrieve a connection. Retrieves one connection by id, with its computed status. Pass `include[]=accounts` to embed its accounts. */
    getConnection(...args: RequestArgs<"get_connection">) {
        return this.request("get_connection", ...args);
    }
    /** Revoke a connection. Withdraws consent at the provider, disables dependent syncs, and queues the data deletion. Fiskil revokes the consent, SnapTrade deregisters the brokerage authorisation, and Akahu revokes the authorisation for this one bank only; other New Zealand banks on the same Akahu account keep working. Emits `connection.revoked`. */
    revokeConnection(...args: RequestArgs<"revoke_connection">) {
        return this.request("revoke_connection", ...args);
    }
    /** List consents. CDR consent arrangements (and their brokerage and NZ equivalents), newest first. */
    listConsents(...args: RequestArgs<"list_consents">) {
        return this.request("list_consents", ...args);
    }
    /** Retrieve a consent. Retrieves one consent arrangement by id. */
    getConsent(...args: RequestArgs<"get_consent">) {
        return this.request("get_consent", ...args);
    }
    /** List accounts. Accounts across every connection, newest first. Filter to one connection with `connection`. */
    listAccounts(...args: RequestArgs<"list_accounts">) {
        return this.request("list_accounts", ...args);
    }
    /** Retrieve an account. Retrieves one account by id: its identity, type and currency. Balances and details are separate endpoints. */
    getAccount(...args: RequestArgs<"get_account">) {
        return this.request("get_account", ...args);
    }
    /** Retrieve the account balance. Banking accounts only. Pass the `account` field with an acct_ id whose `category` from list_accounts is `banking`; use list_holdings for brokerage accounts. May be served from the provider-specific connection gateway cache. When Redbark caching is disabled, Fiskil live refreshes are limited to once per account every 15 minutes; earlier requests return `429 balance_refresh_limited` with `Retry-After`. Never written to Redbark database or logs. */
    getAccountBalance(...args: RequestArgs<"get_account_balance">) {
        return this.request("get_account_balance", ...args);
    }
    /** Retrieve account details. Product name, rates, fees, features and loan details as the bank reports them. Pass the `account` field with a banking acct_ id returned by list_accounts; brokerage accounts are not supported. */
    getAccountDetails(...args: RequestArgs<"get_account_details">) {
        return this.request("get_account_details", ...args);
    }
    /** List balances. The bulk form of get_account_balance: pass one or more `account` query parameters (banking acct_ ids from list_accounts) and get every balance back in one call, in the order requested. Each item carries its own freshness, so a stale or unavailable read on one account never blocks the rest. May be served from the provider-specific connection gateway cache. Never written to Redbark database or logs. */
    listBalances(...args: RequestArgs<"list_balances">) {
        return this.request("list_balances", ...args);
    }
    /** List transactions. Reads exactly one banking or Documents account, newest first. First call: pass `account` (not accountId or connectionId), optional `from`/`to`, and limit at most 100. Later pages: pass the opaque `page` token instead of offset. `from` must not be after `to`; banking history is limited to about 7 years. Omitting `from` restricts results to the last 30 days; pass it explicitly for older history, including imported Documents rows. Amounts are integer minor units; `category` is the user category the transaction resolves to. Transactions include provider-supplied `reference` and `extended_description`, each null when unavailable. When the 5,000 row ceiling is hit the response carries `X-Redbark-Truncated: true` and a non-null next_page_url. */
    listTransactions(...args: RequestArgs<"list_transactions">) {
        return this.request("list_transactions", ...args);
    }
    /** Retrieve a transaction. Looks the transaction up by provider id within the given account and date window (defaults to the last 30 days). Requires `account`. Includes pending transactions and provider-supplied `reference` and `extended_description`, each null when unavailable. Searches at most 5,000 provider rows within a bounded page budget. If the search cannot confirm absence within that budget, returns 400 transaction_search_incomplete: narrow the from/to date range and retry. Returns 404 only when the valid window is exhausted without a match, or the transaction/account scope is invalid. */
    getTransaction(...args: RequestArgs<"get_transaction">) {
        return this.request("get_transaction", ...args);
    }
    /** List holdings. Live positions for one brokerage account. */
    listHoldings(...args: RequestArgs<"list_holdings">) {
        return this.request("list_holdings", ...args);
    }
    /** List trades. Executed trades for one brokerage account, newest first. */
    listTrades(...args: RequestArgs<"list_trades">) {
        return this.request("list_trades", ...args);
    }
    /** List provider categories. The fixed category vocabulary banks and enrichment assign to transactions (what v1 served at /categories). Subcategories carry their parent. Not paginated. */
    listProviderCategories(...args: RequestArgs<"list_provider_categories">) {
        return this.request("list_provider_categories", ...args);
    }
    /** List syncs. Syncs on the account, newest first. Filter by `status` (repeat with `status[]=` for several), `enabled` or `destination`; pass `include[]=latest_run` to embed each sync's most recent run. */
    listSyncs(...args: RequestArgs<"list_syncs">) {
        return this.request("list_syncs", ...args);
    }
    /** Create a sync. Creates a sync from accounts to a destination and queues its first run. The destination must be active (have a target); YNAB needs account_mappings; brokerage accounts need a Sheets destination. One sync per destination. */
    createSync(...args: RequestArgs<"create_sync">) {
        return this.request("create_sync", ...args);
    }
    /** Retrieve a sync. Retrieves one sync by id. Pass `include[]=latest_run` to embed its most recent run. */
    getSync(...args: RequestArgs<"get_sync">) {
        return this.request("get_sync", ...args);
    }
    /** Update a sync. Partial update: name, enabled, accounts, account mappings, options and metadata. Destination and type are fixed; create a new sync to change them. */
    updateSync(...args: RequestArgs<"update_sync">) {
        return this.request("update_sync", ...args);
    }
    /** Update a sync (PATCH alias). Partial update: name, enabled, accounts, account mappings, options and metadata. Destination and type are fixed; create a new sync to change them. */
    patchSync(...args: RequestArgs<"patch_sync">) {
        return this.request("patch_sync", ...args);
    }
    /** Delete a sync. Removes the sync and its run history. Rulesets and destinations are left in place. */
    deleteSync(...args: RequestArgs<"delete_sync">) {
        return this.request("delete_sync", ...args);
    }
    /** Run a sync now. Queues a run, or joins the already scheduled logical job, and returns its latest run. Poll `GET /v2/sync_runs/{id}` or subscribe to `sync_run.*` events. */
    runSync(...args: RequestArgs<"run_sync">) {
        return this.request("run_sync", ...args);
    }
    /** Resync from the start date. Rewinds the sync so the next run re-reads from `options.data_from`, then queues that run. Requires `{ "confirm": true }`. */
    resyncSync(...args: RequestArgs<"resync_sync">) {
        return this.request("resync_sync", ...args);
    }
    /** List runs for a sync. Runs from the last 90 days, newest first. */
    listSyncRuns(...args: RequestArgs<"list_sync_runs">) {
        return this.request("list_sync_runs", ...args);
    }
    /** Retrieve a run. Retrieves one sync run by id, with its status and any error. */
    getSyncRun(...args: RequestArgs<"get_sync_run">) {
        return this.request("get_sync_run", ...args);
    }
    /** Cancel a queued run. Only runs still `queued` can be cancelled; a run that has started returns 409 `run_not_cancellable`. */
    cancelSyncRun(...args: RequestArgs<"cancel_sync_run">) {
        return this.request("cancel_sync_run", ...args);
    }
    /** List category mappings. How provider categories map onto destination categories for this sync (YNAB budget categories). */
    listSyncCategoryMappings(
        ...args: RequestArgs<"list_sync_category_mappings">
    ) {
        return this.request("list_sync_category_mappings", ...args);
    }
    /** Replace category mappings. Replaces the full set of provider-to-destination category mappings for this sync. The sync must have a destination; each source category can appear at most once. */
    setSyncCategoryMappings(
        ...args: RequestArgs<"set_sync_category_mappings">
    ) {
        return this.request("set_sync_category_mappings", ...args);
    }
    /** List categories. Your taxonomy: groups (parent null) and their categories, in display order. Seeds the default taxonomy on first use. Filters: `parent` (a group id, or `none` for groups only), `archived`. */
    listCategories(...args: RequestArgs<"list_categories">) {
        return this.request("list_categories", ...args);
    }
    /** Create a group or category. Omit `parent` to create a group; pass a group id to create a category inside it. */
    createCategory(...args: RequestArgs<"create_category">) {
        return this.request("create_category", ...args);
    }
    /** Reset the taxonomy. Drops every group, category and source claim and reseeds the default template. Requires `{ "confirm": true }`. */
    resetCategories(...args: RequestArgs<"reset_categories">) {
        return this.request("reset_categories", ...args);
    }
    /** Retrieve a category. Retrieves one group or category by id. */
    getCategory(...args: RequestArgs<"get_category">) {
        return this.request("get_category", ...args);
    }
    /** Update a category. Rename, recolour, reparent (categories only), reorder or archive. */
    updateCategory(...args: RequestArgs<"update_category">) {
        return this.request("update_category", ...args);
    }
    /** Update a category (PATCH alias). Rename, recolour, reparent (categories only), reorder or archive. */
    patchCategory(...args: RequestArgs<"patch_category">) {
        return this.request("patch_category", ...args);
    }
    /** Delete a group or category. A group with categories returns 409 `category_has_children` unless `cascade=true`. Pass `reassign_to` to move this category's source claims onto another category; otherwise its sources fall back to the provider category. */
    deleteCategory(...args: RequestArgs<"delete_category">) {
        return this.request("delete_category", ...args);
    }
    /** Replace the claimed sources. Sets which provider categories route to this category. A source belongs to one category, so claiming it moves it; the response lists where each moved source came from. */
    setCategorySources(...args: RequestArgs<"set_category_sources">) {
        return this.request("set_category_sources", ...args);
    }
    /** List event destinations. Webhook endpoints registered to receive events, newest first. Signing secrets are never included. */
    listEventDestinations(...args: RequestArgs<"list_event_destinations">) {
        return this.request("list_event_destinations", ...args);
    }
    /** Create an event destination. A webhook endpoint that receives signed thin events. The signing secret is returned in `webhook_endpoint.signing_secret` on create and rotate responses only (shown once); elsewhere it is null. Max 10 per account. */
    createEventDestination(...args: RequestArgs<"create_event_destination">) {
        return this.request("create_event_destination", ...args);
    }
    /** Retrieve an event destination. Retrieves one event destination by id. The signing secret is never included. */
    getEventDestination(...args: RequestArgs<"get_event_destination">) {
        return this.request("get_event_destination", ...args);
    }
    /** Update an event destination. Rename, change the webhook url, enabled events or metadata. */
    updateEventDestination(...args: RequestArgs<"update_event_destination">) {
        return this.request("update_event_destination", ...args);
    }
    /** Update an event destination (PATCH alias). Same as POST /event_destinations/{id}. */
    patchEventDestination(...args: RequestArgs<"patch_event_destination">) {
        return this.request("patch_event_destination", ...args);
    }
    /** Delete an event destination. Removes the event destination; no further events are delivered to it. */
    deleteEventDestination(...args: RequestArgs<"delete_event_destination">) {
        return this.request("delete_event_destination", ...args);
    }
    /** Enable an event destination. Resumes deliveries and clears the consecutive-failure count. */
    enableEventDestination(...args: RequestArgs<"enable_event_destination">) {
        return this.request("enable_event_destination", ...args);
    }
    /** Disable an event destination. Stops deliveries without deleting the destination; it can be re-enabled at any time. */
    disableEventDestination(...args: RequestArgs<"disable_event_destination">) {
        return this.request("disable_event_destination", ...args);
    }
    /** Send a ping event. Emits `event_destination.ping` to this destination only and returns the event. */
    pingEventDestination(...args: RequestArgs<"ping_event_destination">) {
        return this.request("ping_event_destination", ...args);
    }
    /** Rotate the signing secret. Issues a new secret and keeps the previous one valid for 24 hours; during the overlap every delivery carries one `v1=` per active secret. The new secret is returned in `webhook_endpoint.signing_secret`. */
    rotateEventDestinationSecret(
        ...args: RequestArgs<"rotate_event_destination_secret">
    ) {
        return this.request("rotate_event_destination_secret", ...args);
    }
    /** List events. The last 30 days of events for resources this key can read, newest first. Filter with `type[]=` (exact types, families like `sync_run.*`, or `*` for all readable types). */
    listEvents(...args: RequestArgs<"list_events">) {
        return this.request("list_events", ...args);
    }
    /** Retrieve an event. The full event with `data`, `changes` and its delivery attempts. */
    getEvent(...args: RequestArgs<"get_event">) {
        return this.request("get_event", ...args);
    }
    /** Redeliver an event. Queues a fresh delivery to every subscribed destination within the 30 day window. Optional JSON body `{ "event_destination": "ed_…" }` limits it to one destination. */
    redeliverEvent(...args: RequestArgs<"redeliver_event">) {
        return this.request("redeliver_event", ...args);
    }
    /** Create a link session. Mints a hosted consent flow. Send the user to `url`; they sign in to Redbark (same account as the key), complete the bank consent, and land on `return_url`. Poll `GET /v2/link_sessions/{id}` or subscribe to `connection.created`. Returns `403 subscription_required` when the account has no active trial or subscription, for every caller and for reauthorization too, `403 connection_limit` when the plan has no free connection slot (a reauthorization is exempt) and `403 professional_required` for a brokerage session on a plan without brokerage. The Redbark apps open the page with the one-time `start_token` sent as the `X-Redbark-Link-Start` header and return to their registered app link callback; API keys and third-party OAuth clients always sign in on the page and use an https `return_url`. */
    createLinkSession(...args: RequestArgs<"create_link_session">) {
        return this.request("create_link_session", ...args);
    }
    /** Retrieve a link session. Retrieves one link session by id, including its status and the connection it produced once completed. */
    getLinkSession(...args: RequestArgs<"get_link_session">) {
        return this.request("get_link_session", ...args);
    }
    /** Reauthorize a connection. Returns a link session bound to this connection. Completing it renews the existing connection in place: the connection keeps its id and its accounts, no new connection is created, and exactly one `connection.refreshed` event is emitted. Fiskil amends the same consent and resets its period, SnapTrade reconnects the same brokerage authorization, Akahu restores the same bank, and Plaid reopens Plaid Link in update mode on the same Item. A reauthorization takes no connection slot. Returns `404 resource_missing` when the connection no longer exists (for example once an expired consent has been deleted), in which case start a new link session instead, and `403 subscription_required` when the account has no active trial or subscription. */
    reauthorizeConnection(...args: RequestArgs<"reauthorize_connection">) {
        return this.request("reauthorize_connection", ...args);
    }
    /** Refresh a connection. Queues account discovery for the connection when it is active, so accounts the bank added or changed are picked up, and a run for every enabled sync that reads this connection (skipping any already running). Returns the queued sync runs; account discovery runs in the background and returns no run. */
    refreshConnection(...args: RequestArgs<"refresh_connection">) {
        return this.request("refresh_connection", ...args);
    }
    /** List institutions. Banks and brokerages you can connect, across Fiskil (Australia), Akahu (New Zealand), Plaid (United States) and SnapTrade (brokerages). Filter by `provider`, `country`, `type` or `popular`, and search with `q`. Popular lists are sorted by `popular_rank`; everything else is sorted by name. Fiskil institutions report current availability. Akahu, Plaid and SnapTrade institutions have no availability feed, so they are listed as available with a null `status`. Plaid institutions are search-only: they are listed only when `q` has at least 2 characters, and without it `provider=plaid` or `country=US` returns an empty list. A provider whose directory cannot be loaded contributes no rows. Pass an institution `id` as `institution` when creating a link session for the same provider. */
    listInstitutions(...args: RequestArgs<"list_institutions">) {
        return this.request("list_institutions", ...args);
    }
    /** Create a destination link. Hosted OAuth for Sheets, Notion, Airtable or YNAB. On completion a draft destination is created; set its target with `POST /v2/destinations/{id}` (list options at `GET /v2/destinations/{id}/resources`). */
    createDestinationLink(...args: RequestArgs<"create_destination_link">) {
        return this.request("create_destination_link", ...args);
    }
    /** Retrieve a destination link. Retrieves one destination link by id, including its status and the draft destination it produced once completed. */
    getDestinationLink(...args: RequestArgs<"get_destination_link">) {
        return this.request("get_destination_link", ...args);
    }
    /** List destinations. Destinations on the account, newest first. Filter by `type` (sheets, notion, airtable, ynab or webhook). */
    listDestinations(...args: RequestArgs<"list_destinations">) {
        return this.request("list_destinations", ...args);
    }
    /** Create a webhook destination. Webhook destinations are created directly. Sheets, Notion, Airtable and YNAB go through `POST /v2/destination_links`. The signing secret is returned in `config.signing_secret` on create and rotate responses only (shown once); elsewhere it is null. */
    createDestination(...args: RequestArgs<"create_destination">) {
        return this.request("create_destination", ...args);
    }
    /** Retrieve a destination. Retrieves one destination by id, with its status and target. */
    getDestination(...args: RequestArgs<"get_destination">) {
        return this.request("get_destination", ...args);
    }
    /** Update a destination. Rename, change the target (spreadsheet/sheet, database, base/table, budget, or webhook url) or metadata. Setting the target on a draft destination makes it active. */
    updateDestination(...args: RequestArgs<"update_destination">) {
        return this.request("update_destination", ...args);
    }
    /** Update a destination (PATCH alias). Rename, change the target (spreadsheet/sheet, database, base/table, budget, or webhook url) or metadata. Setting the target on a draft destination makes it active. */
    patchDestination(...args: RequestArgs<"patch_destination">) {
        return this.request("patch_destination", ...args);
    }
    /** Delete a destination. Removes the destination; syncs that only wrote here are deleted too. 409 `destination_in_use` while a run is writing to it. */
    deleteDestination(...args: RequestArgs<"delete_destination">) {
        return this.request("delete_destination", ...args);
    }
    /** Rotate a webhook signing secret. Webhook destinations only. Issues a new signing secret, returned in `config.signing_secret` on this response only. */
    rotateDestinationSecret(...args: RequestArgs<"rotate_destination_secret">) {
        return this.request("rotate_destination_secret", ...args);
    }
    /** Re-enable a disabled destination. Clears the consecutive-failure count and resumes writes to the destination. */
    enableDestination(...args: RequestArgs<"enable_destination">) {
        return this.request("enable_destination", ...args);
    }
    /** List what a destination offers. Spreadsheets and sheets (Sheets), databases (Notion), bases and tables (Airtable), budgets, accounts and categories (YNAB). `type` narrows; `parent` scopes to a spreadsheet, base or budget. Live from the provider. */
    listDestinationResources(
        ...args: RequestArgs<"list_destination_resources">
    ) {
        return this.request("list_destination_resources", ...args);
    }
    /** List rulesets. Rulesets on the account, newest first. */
    listRulesets(...args: RequestArgs<"list_rulesets">) {
        return this.request("list_rulesets", ...args);
    }
    /** Create a ruleset. Creates an empty, enabled ruleset. Attach it to a sync with POST /v2/syncs/{id}/rulesets, then add rules. */
    createRuleset(...args: RequestArgs<"create_ruleset">) {
        return this.request("create_ruleset", ...args);
    }
    /** Retrieve a ruleset. Retrieves one ruleset by id, with its rule count and the syncs it is attached to. */
    getRuleset(...args: RequestArgs<"get_ruleset">) {
        return this.request("get_ruleset", ...args);
    }
    /** Update a ruleset. Rename, enable/disable or change metadata. */
    updateRuleset(...args: RequestArgs<"update_ruleset">) {
        return this.request("update_ruleset", ...args);
    }
    /** Update a ruleset (PATCH alias). Same as POST /rulesets/{id}. */
    patchRuleset(...args: RequestArgs<"patch_ruleset">) {
        return this.request("patch_ruleset", ...args);
    }
    /** Delete a ruleset. Rules and sync attachments go with it. */
    deleteRuleset(...args: RequestArgs<"delete_ruleset">) {
        return this.request("delete_ruleset", ...args);
    }
    /** Duplicate a ruleset. Optional JSON body `{ "name": "…" }`. */
    duplicateRuleset(...args: RequestArgs<"duplicate_ruleset">) {
        return this.request("duplicate_ruleset", ...args);
    }
    /** List rules in a ruleset. The rules in this ruleset, in evaluation order (position). Rules run top to bottom; the first match wins. */
    listRulesetRules(...args: RequestArgs<"list_ruleset_rules">) {
        return this.request("list_ruleset_rules", ...args);
    }
    /** Create a rule. Up to 50 rules per ruleset; new rules go last. */
    createRule(...args: RequestArgs<"create_rule">) {
        return this.request("create_rule", ...args);
    }
    /** Reorder rules. Pass every rule id in the ruleset, in the desired order. */
    reorderRulesetRules(...args: RequestArgs<"reorder_ruleset_rules">) {
        return this.request("reorder_ruleset_rules", ...args);
    }
    /** Preview a ruleset. Dry run: evaluates the ruleset against recent transactions of one account and returns what each rule would do. Nothing is written. Heavy tier. */
    previewRuleset(...args: RequestArgs<"preview_ruleset">) {
        return this.request("preview_ruleset", ...args);
    }
    /** Retrieve a rule. Retrieves one rule by id, with its conditions and action. */
    getRule(...args: RequestArgs<"get_rule">) {
        return this.request("get_rule", ...args);
    }
    /** Update a rule. Rename, change conditions, action, enabled state or metadata. Fields are replaced whole, not merged. */
    updateRule(...args: RequestArgs<"update_rule">) {
        return this.request("update_rule", ...args);
    }
    /** Update a rule (PATCH alias). Same as POST /rules/{id}. */
    patchRule(...args: RequestArgs<"patch_rule">) {
        return this.request("patch_rule", ...args);
    }
    /** Delete a rule. Removes the rule from its ruleset; the remaining rules keep their order. */
    deleteRule(...args: RequestArgs<"delete_rule">) {
        return this.request("delete_rule", ...args);
    }
    /** Attach a ruleset to a sync. A sync has at most one ruleset; pass `[]` to detach. */
    attachSyncRuleset(...args: RequestArgs<"attach_sync_ruleset">) {
        return this.request("attach_sync_ruleset", ...args);
    }
}
