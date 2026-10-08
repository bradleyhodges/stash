// Generated from spec/openapi.json. Run pnpm generate; do not edit.
export interface Schemas {
    Account: {
        id: string;
        object: "account";
        plan: string;
        status: string | null;
        entitlements: {
            api_access: boolean;
            brokerage: boolean;
        };
        limits: {
            /** -1 means unlimited */
            connections: number;
            accounts: number;
            syncs: number;
            destinations: number;
        };
        /** Current resource usage, counted the same way plan fit is evaluated. */
        usage: {
            /** Linked connections counted against the plan limit. */
            connections: number;
            accounts: number;
            brokerage_connections: number;
        };
        /** Whether each paid plan can hold the current usage. Evaluated on connections, accounts and brokerage connections; API activity is not considered. */
        plan_fit: {
            plans: Array<{
                plan: "saver" | "developer" | "professional";
                fits: boolean;
                /** Empty when the plan fits. */
                reasons: Array<{
                    /** What the plan cannot hold. connections and accounts exceed the plan limit; brokerage means the plan includes no brokerage connections. More codes may be added. */
                    code: "connections" | "accounts" | "brokerage";
                    /** Current usage of the resource. */
                    count: number;
                    /** What the plan allows. 0 for brokerage on a plan without it. */
                    limit: number;
                }>;
            }>;
            /** The cheapest paid plan the current usage fits. */
            recommended: "saver" | "developer" | "professional";
        };
        /** Subscription details from the stored billing record. */
        billing: {
            /** Where the subscription is managed: stripe (billed on the web), apple (billed through the App Store), or none (no billing record). More sources may be added; treat unknown values as opaque. */
            source: "stripe" | "apple" | "none";
            /** Billing interval, or null without a subscription. */
            interval: "month" | "year" | null;
            /** End of the current billing period, or null. */
            period_end: string | null;
            /** When the trial ends, or null when not trialing. */
            trial_end: string | null;
            /** True while the account is on a Stripe trial that was started in the app. The app uses it to offer the App Store subscription in its place. */
            app_trial: boolean;
            /** True for an account created in the app that has never started a trial or subscription. The app shows its plan screen until one exists. */
            needs_plan: boolean;
            /** True when the subscription has ended and had been paid for, so it was not a trial that ran out. False while a subscription is live. */
            paid_before: boolean;
        };
        timezone: string;
        api_version: string;
        /** The calling API key, or null when authenticated with OAuth. */
        key: {
            id: string;
            name: string;
            scopes: Array<Schemas["Scope"]>;
            legacy: boolean;
        } | null;
        livemode: boolean;
    };
    Scope:
        | "account:read"
        | "connections:read"
        | "connections:write"
        | "data:read"
        | "categories:read"
        | "categories:write"
        | "destinations:read"
        | "destinations:write"
        | "syncs:read"
        | "syncs:write"
        | "rules:read"
        | "rules:write"
        | "events:read"
        | "events:write"
        | "keys:write";
    Error: {
        error: {
            type:
                | "invalid_request_error"
                | "authentication_error"
                | "permission_error"
                | "rate_limit_error"
                | "idempotency_error"
                | "upstream_error"
                | "api_error";
            code: string;
            message: string;
            param: string | null;
            doc_url: string;
            request_id: string;
        };
    };
    ApiKeyList: {
        object: "list";
        data: Array<Schemas["ApiKey"]>;
        next_page_url: string | null;
        previous_page_url: string | null;
    };
    ApiKey: {
        id: string;
        object: "api_key";
        name: string;
        /** First 16 characters of the secret, for display */
        prefix: string;
        scopes: Array<Schemas["Scope"]>;
        /** Created before scopes existed; holds every :read scope */
        legacy: boolean;
        /** Only present on create and rotate responses */
        secret: string | null;
        /** IPv4 addresses or CIDRs and exact IPv6 addresses. IPv6 CIDR is not enforced and is rejected at create time. IPv6 entries are normalized to canonical RFC 5952 form (lowercase, compressed, no leading zeros) on write. Immutable after create. */
        allowed_ips: Array<string> | null;
        expires_at: string | null;
        /** Set after rotate: when this key stops working */
        expiring_at: string | null;
        last_used_at: string | null;
        rotated_from: string | null;
        status: "active" | "expiring" | "revoked" | "expired";
        /** Up to 50 string pairs. Set a key to null in an update to unset it. */
        metadata: {
            [key: string]: string;
        } | null;
        livemode: boolean;
        created: string;
        updated: string;
    };
    CreateApiKey: {
        name: string;
        scopes: Array<Schemas["Scope"]>;
        /** IPv4 addresses or CIDRs and exact IPv6 addresses (no IPv6 CIDR). IPv6 entries are normalized to canonical RFC 5952 form on write. Up to 20 entries. */
        allowed_ips?: Array<string> | null;
        expires_at?: string | null;
        /** Up to 50 string pairs. Set a key to null to unset it. */
        metadata?: {
            [key: string]: string | null;
        };
    };
    UpdateApiKey: {
        name?: string;
        /** Up to 50 string pairs. Set a key to null to unset it. */
        metadata?: {
            [key: string]: string | null;
        };
    };
    ConnectionList: {
        object: "list";
        data: Array<Schemas["Connection"]>;
        next_page_url: string | null;
        previous_page_url: string | null;
    };
    Connection: {
        id: string;
        object: "connection";
        provider: ("fiskil" | "akahu" | "snaptrade") | string;
        category: "banking" | "brokerage";
        institution: {
            id: string;
            name: string;
            logo: string | null;
        };
        status:
            | "pending"
            | "active"
            | "expiring"
            | "expired"
            | "invalidated"
            | "revoked";
        consent: {
            id: string;
            status: string;
            expires_at: string | null;
        } | null;
        /** include[]=accounts */
        accounts: Array<Schemas["AccountItem"]> | null;
        account_count: number;
        last_refreshed_at: string | null;
        ready_at: string | null;
        /** Up to 50 string pairs. Set a key to null in an update to unset it. */
        metadata: {
            [key: string]: string;
        } | null;
        livemode: boolean;
        created: string;
        updated: string;
    };
    AccountItem: {
        id: string;
        object: "account_item";
        connection: string;
        provider: string;
        category: "banking" | "brokerage";
        name: string;
        type: string;
        institution: {
            id: string;
            name: string;
            logo: string | null;
        };
        /** Masked, last four digits only */
        account_number: string | null;
        currency: string;
        status: string;
        last_updated_at: string | null;
        livemode: boolean;
        created: string;
        updated: string;
    };
    ConsentList: {
        object: "list";
        data: Array<Schemas["Consent"]>;
        next_page_url: string | null;
        previous_page_url: string | null;
    };
    Consent: {
        id: string;
        object: "consent";
        connection: string | null;
        status: "active" | "expiring" | "expired" | "withdrawn";
        purpose: string;
        data_types: Array<string>;
        expires_at: string | null;
        withdrawn_at: string | null;
        termination_reason: string | null;
        livemode: boolean;
        created: string;
        updated: string;
    };
    AccountItemList: {
        object: "list";
        data: Array<Schemas["AccountItem"]>;
        next_page_url: string | null;
        previous_page_url: string | null;
    };
    Balance: {
        object: "balance";
        account: string;
        current: Schemas["Money"];
        available: Schemas["Money"];
        currency: string | null;
        observed_at: string | null;
        freshness: "fresh" | "stale" | "unavailable" | null;
        livemode: boolean;
    };
    Money: {
        amount: number;
        currency: string;
    } | null;
    AccountDetails: {
        object: "account_details";
        account: string;
        product_name: string | null;
        deposit_rate: string | null;
        deposit_rates: Array<{
            [key: string]: unknown;
        }>;
        lending_rate: string | null;
        lending_rates: Array<{
            [key: string]: unknown;
        }>;
        fees: Array<{
            [key: string]: unknown;
        }>;
        features: Array<{
            [key: string]: unknown;
        }>;
        loan_details: {
            [key: string]: unknown;
        } | null;
        livemode: boolean;
    };
    BalanceList: {
        object: "list";
        data: Array<Schemas["Balance"]>;
        next_page_url: string | null;
        previous_page_url: string | null;
    };
    TransactionList: {
        object: "list";
        data: Array<Schemas["Transaction"]>;
        next_page_url: string | null;
        previous_page_url: string | null;
    };
    Transaction: {
        id: string;
        object: "transaction";
        account: string;
        status: string;
        /** Local date YYYY-MM-DD */
        date: string;
        datetime: string | null;
        post_date: string | null;
        post_datetime: string | null;
        value_date: string | null;
        value_datetime: string | null;
        description: string;
        /** Provider-supplied payment reference, or null when unavailable */
        reference: string | null;
        /** Additional provider-supplied transaction description, or null when unavailable */
        extended_description: string | null;
        amount: Schemas["Money"];
        direction: string;
        provider_category: string | null;
        /** The user category (cat_) this transaction resolves to */
        category: string | null;
        merchant_name: string | null;
        merchant_category_code: string | null;
        livemode: boolean;
    };
    HoldingList: {
        object: "list";
        data: Array<Schemas["Holding"]>;
        next_page_url: string | null;
        previous_page_url: string | null;
    };
    Holding: {
        id: string;
        object: "holding";
        account: string;
        /** Id of the underlying instrument, shared by every position in it (e.g. staked and unstaked balances of the same asset) */
        instrument_id: string | null;
        symbol: string;
        name: string | null;
        exchange: string | null;
        currency: string;
        quantity: string;
        average_price: Schemas["Money"];
        current_price: Schemas["Money"];
        market_value: Schemas["Money"];
        unrealized_pnl: Schemas["Money"];
        /** The individual rows the broker reported for this instrument, ordered by quantity descending. One entry when the broker reported a single row; more than one when it reported several for the same instrument (e.g. staked and unstaked balances), which the fields above aggregate. */
        positions: Array<Schemas["HoldingPosition"]>;
        livemode: boolean;
    };
    HoldingPosition: {
        quantity: string;
        average_price: Schemas["Money"];
        current_price: Schemas["Money"];
        market_value: Schemas["Money"];
        unrealized_pnl: Schemas["Money"];
    };
    TradeList: {
        object: "list";
        data: Array<Schemas["Trade"]>;
        next_page_url: string | null;
        previous_page_url: string | null;
    };
    Trade: {
        id: string;
        object: "trade";
        account: string;
        symbol: string;
        name: string | null;
        type: string;
        quantity: string;
        price: Schemas["Money"];
        currency: string;
        total_amount: Schemas["Money"];
        fees: Schemas["Money"];
        trade_date: string;
        settlement_date: string | null;
        description: string | null;
        livemode: boolean;
    };
    ProviderCategoryList: {
        object: "list";
        data: Array<Schemas["ProviderCategory"]>;
        next_page_url: string | null;
        previous_page_url: string | null;
    };
    ProviderCategory: {
        object: "provider_category";
        key: string;
        label: string;
        parent: string | null;
        provider: string;
    };
    SyncList: {
        object: "list";
        data: Array<Schemas["Sync"]>;
        next_page_url: string | null;
        previous_page_url: string | null;
    };
    Sync: {
        id: string;
        object: "sync";
        name: string | null;
        type: ("transactions" | "accounts" | "holdings" | "trades") | string;
        enabled: boolean;
        status: "idle" | "running" | "waiting" | "attention";
        attention: {
            code: string;
            message: string;
        } | null;
        destination: {
            id: string;
            type: string;
            name: string;
            mapping_mode: "bulk" | "per_account";
        } | null;
        accounts: Array<string>;
        account_mappings: Array<{
            account: string;
            /** Destination resource id (sheet tab id, YNAB account id, ...) */
            resource: string;
            resource_name: string | null;
        }>;
        options: {
            data_from: string | null;
            include_pending: boolean;
            mask_account_numbers: boolean;
            custom_categories: boolean;
            include_balances_tab: boolean;
        };
        rulesets: Array<string>;
        latest_run: Schemas["SyncRun"];
        last_synced_at: string | null;
        /** Up to 50 string pairs. Set a key to null in an update to unset it. */
        metadata: {
            [key: string]: string;
        } | null;
        livemode: boolean;
        created: string;
        updated: string;
    };
    /** include[]=latest_run */
    SyncRun: {
        id: string;
        object: "sync_run";
        sync: string;
        destination: string;
        status: "queued" | "running" | "succeeded" | "failed" | "cancelled";
        trigger: "schedule" | "api" | "dashboard" | "webhook" | "resync";
        counts: {
            processed: number | null;
            added: number | null;
            updated: number | null;
            rejected: number | null;
            skipped_by_rules: number | null;
        };
        failure: {
            code: string;
            message: string;
            retryable: boolean;
        } | null;
        started_at: string | null;
        completed_at: string | null;
        duration_ms: number | null;
        livemode: boolean;
        created: string;
    } | null;
    CreateSync: {
        /** Default transactions */
        type?: "transactions" | "accounts" | "holdings" | "trades";
        name?: string | null;
        destination: string;
        accounts: Array<string>;
        /** Sheets only: per_account writes each account to its own tab (created for you when account_mappings is omitted) */
        mapping_mode?: "bulk" | "per_account";
        /** Required for YNAB (budget account per bank account); optional for Sheets per_account */
        account_mappings?: Array<{
            account: string;
            resource: string;
            resource_name?: string | null;
        }>;
        category_mappings?: Array<{
            source: string;
            destination_category: string;
            destination_category_name?: string | null;
        }>;
        rulesets?: Array<string>;
        options?: {
            /** YYYY-MM-DD; default 6 months (3 on trial), floor 84 months */
            data_from?: string;
            include_pending?: boolean;
            mask_account_numbers?: boolean;
            custom_categories?: boolean;
            include_balances_tab?: boolean;
        };
        /** Queue the first run immediately (default true) */
        run_now?: boolean;
        /** Up to 50 string pairs. Set a key to null to unset it. */
        metadata?: {
            [key: string]: string | null;
        };
    };
    UpdateSync: {
        name?: string | null;
        enabled?: boolean;
        accounts?: Array<string>;
        account_mappings?: Array<{
            account: string;
            resource: string;
            resource_name?: string | null;
        }>;
        options?: {
            data_from?: string;
            include_pending?: boolean;
            mask_account_numbers?: boolean;
            custom_categories?: boolean;
            include_balances_tab?: boolean;
        };
        /** Up to 50 string pairs. Set a key to null to unset it. */
        metadata?: {
            [key: string]: string | null;
        };
    };
    Confirm: {
        confirm: true;
    };
    SyncRunList: {
        object: "list";
        data: Array<Schemas["SyncRun"]>;
        next_page_url: string | null;
        previous_page_url: string | null;
    };
    CategoryMappingList: {
        object: "list";
        data: Array<{
            /** Provider category code */
            source: string;
            destination_category: string;
            destination_category_name: string | null;
        }>;
        next_page_url: string | null;
        previous_page_url: string | null;
    };
    SetCategoryMappings: {
        mappings: Array<{
            source: string;
            destination_category: string;
            destination_category_name?: string | null;
        }>;
    };
    CategoryList: {
        object: "list";
        data: Array<Schemas["Category"]>;
        next_page_url: string | null;
        previous_page_url: string | null;
    };
    Category: {
        id: string;
        object: "category";
        name: string;
        /** null for a group */
        parent: string | null;
        icon: string | null;
        color: string | null;
        position: number;
        archived: boolean;
        /** Provider category codes this category claims */
        sources: Array<string>;
        /** Children, for a group */
        category_count: number;
        /** Up to 50 string pairs. Set a key to null in an update to unset it. */
        metadata: {
            [key: string]: string;
        } | null;
        livemode: boolean;
        created: string;
        updated: string;
    };
    CreateCategory: {
        name: string;
        /** Group id; omit to create a group */
        parent?: string | null;
        icon?: string | null;
        color?: string | null;
        /** Up to 50 string pairs. Set a key to null to unset it. */
        metadata?: {
            [key: string]: string | null;
        };
    };
    UpdateCategory: {
        name?: string;
        parent?: string;
        icon?: string | null;
        color?: string | null;
        position?: number;
        archived?: boolean;
        /** Up to 50 string pairs. Set a key to null to unset it. */
        metadata?: {
            [key: string]: string | null;
        };
    };
    ClaimResult: {
        category: Schemas["Category"];
        released_from: Array<{
            category: string;
            sources: Array<string>;
        }>;
    };
    SetCategorySources: {
        sources: Array<string>;
    };
    EventDestinationList: {
        object: "list";
        data: Array<Schemas["EventDestination"]>;
        next_page_url: string | null;
        previous_page_url: string | null;
    };
    EventDestination: {
        id: string;
        object: "event_destination";
        name: string;
        type: "webhook_endpoint";
        webhook_endpoint: {
            url: string;
            /** Set on create and rotate responses, null elsewhere */
            signing_secret: string | null;
        };
        enabled_events: Array<string>;
        event_payload: "thin" | "snapshot";
        status: "enabled" | "disabled";
        status_details: {
            [key: string]: unknown;
        } | null;
        /** Up to 50 string pairs. Set a key to null in an update to unset it. */
        metadata: {
            [key: string]: string;
        } | null;
        livemode: boolean;
        created: string;
        updated: string;
    };
    CreateEventDestination: {
        name: string;
        type?: "webhook_endpoint";
        webhook_endpoint: {
            url: string;
        };
        /** Event types, families like "sync_run.*", or "*" */
        enabled_events: Array<string>;
        event_payload?: "thin" | "snapshot";
        /** Up to 50 string pairs. Set a key to null to unset it. */
        metadata?: {
            [key: string]: string | null;
        };
    };
    UpdateEventDestination: {
        name?: string;
        webhook_endpoint?: {
            url: string;
        };
        enabled_events?: Array<string>;
        /** Up to 50 string pairs. Set a key to null to unset it. */
        metadata?: {
            [key: string]: string | null;
        };
    };
    Event: {
        id: string;
        object: "event";
        type: string;
        created: string;
        livemode: boolean;
        reason: {
            type: "request" | "schedule" | "provider" | "system";
            request: {
                id: string;
                idempotency_key: string | null;
            } | null;
        };
        related_object: {
            id: string;
            type: string;
            url: string;
        };
        data: {
            [key: string]: unknown;
        } | null;
        changes: {
            [key: string]: unknown;
        } | null;
        /** Only on GET /v2/events/{id} */
        deliveries: Array<{
            id: string;
            event_destination: string;
            status: "pending" | "succeeded" | "failed" | "abandoned";
            attempts: number;
            next_attempt_at: string | null;
            last_attempt_at: string | null;
            last_status_code: number | null;
            last_error: string | null;
        }> | null;
    };
    EventList: {
        object: "list";
        data: Array<Schemas["Event"]>;
        next_page_url: string | null;
        previous_page_url: string | null;
    };
    LinkSession: {
        id: string;
        object: "link_session";
        provider: "fiskil" | "akahu" | "snaptrade" | "plaid";
        institution: string | null;
        status: "pending" | "completed" | "expired" | "failed";
        /** Hosted page to send the user to while pending */
        url: string | null;
        connection: string | null;
        /** Returned once, in the creating response, and only to Redbark's own apps; null everywhere else. Send it as the `X-Redbark-Link-Start` request header when opening `url`. */
        start_token: string | null;
        return_url: string | null;
        failure_reason: string | null;
        expires_at: string;
        completed_at: string | null;
        /** Up to 50 string pairs. Set a key to null in an update to unset it. */
        metadata: {
            [key: string]: string;
        } | null;
        livemode: boolean;
        created: string;
        updated: string;
    };
    CreateLinkSession: {
        provider: "fiskil" | "akahu" | "snaptrade" | "plaid";
        /** Institution id from `GET /v2/institutions` for the same provider, to preselect. Not accepted for plaid: the user picks the bank in Plaid Link. */
        institution?: string | null;
        return_url?: string | null;
        /** Up to 50 string pairs. Set a key to null to unset it. */
        metadata?: {
            [key: string]: string | null;
        };
    };
    Reauthorize: {
        return_url?: string | null;
    };
    InstitutionList: {
        object: "list";
        data: Array<Schemas["Institution"]>;
        next_page_url: string | null;
        previous_page_url: string | null;
    };
    Institution: {
        id: string;
        object: "institution";
        provider: string;
        name: string;
        short_name: string | null;
        logo: string | null;
        available: boolean;
        /** Provider-reported connection status. Null when the provider reports none (Akahu, Plaid, SnapTrade). */
        status: string | null;
        /** ISO 3166-1 alpha-2 country code; null for brokerages */
        country: string | null;
        type: "bank" | "brokerage";
        popular: boolean;
        /** Position in the popular list, 1 first; null when not popular */
        popular_rank: number | null;
    };
    DestinationLink: {
        id: string;
        object: "destination_link";
        type: "sheets" | "notion" | "airtable" | "ynab";
        status: "pending" | "completed" | "expired" | "failed";
        url: string | null;
        destination: string | null;
        return_url: string | null;
        failure_reason: string | null;
        expires_at: string;
        completed_at: string | null;
        /** Up to 50 string pairs. Set a key to null in an update to unset it. */
        metadata: {
            [key: string]: string;
        } | null;
        livemode: boolean;
        created: string;
        updated: string;
    };
    CreateDestinationLink: {
        type: "sheets" | "notion" | "airtable" | "ynab";
        return_url?: string | null;
        /** Up to 50 string pairs. Set a key to null to unset it. */
        metadata?: {
            [key: string]: string | null;
        };
    };
    DestinationList: {
        object: "list";
        data: Array<Schemas["Destination"]>;
        next_page_url: string | null;
        previous_page_url: string | null;
    };
    Destination: {
        id: string;
        object: "destination";
        type: ("sheets" | "airtable" | "notion" | "ynab" | "webhook") | string;
        name: string;
        status: "active" | "incomplete" | "reauth_required" | "disabled";
        /** Type-specific target: spreadsheet_id/sheet_id, database_id, base_id/table_id, budget_id, url */
        target: {
            [key: string]: unknown;
        } | null;
        /** Webhook only; signing_secret is set on create and rotate responses, null elsewhere */
        config: {
            signing_secret: string | null;
        } | null;
        sync_count: number;
        /** Up to 50 string pairs. Set a key to null in an update to unset it. */
        metadata: {
            [key: string]: string;
        } | null;
        livemode: boolean;
        created: string;
        updated: string;
    };
    CreateDestination: {
        /** Only webhook destinations are created directly; OAuth types go through POST /v2/destination_links */
        type: "webhook";
        name: string;
        target: {
            url: string;
        };
        /** Up to 50 string pairs. Set a key to null to unset it. */
        metadata?: {
            [key: string]: string | null;
        };
    };
    UpdateDestination: {
        name?: string;
        target?: {
            [key: string]: unknown;
        };
        /** Up to 50 string pairs. Set a key to null to unset it. */
        metadata?: {
            [key: string]: string | null;
        };
    };
    DestinationResourceList: {
        object: "list";
        data: Array<Schemas["DestinationResource"]>;
        next_page_url: string | null;
        previous_page_url: string | null;
    };
    DestinationResource: {
        object: "destination_resource";
        /** spreadsheet | sheet | database | base | table | budget | account | category */
        type: string;
        id: string;
        name: string;
        parent: string | null;
        extra: {
            [key: string]: unknown;
        } | null;
    };
    RulesetList: {
        object: "list";
        data: Array<Schemas["Ruleset"]>;
        next_page_url: string | null;
        previous_page_url: string | null;
    };
    Ruleset: {
        id: string;
        object: "ruleset";
        name: string;
        enabled: boolean;
        rule_count: number;
        syncs: Array<string>;
        /** Up to 50 string pairs. Set a key to null in an update to unset it. */
        metadata: {
            [key: string]: string;
        } | null;
        livemode: boolean;
        created: string;
        updated: string;
    };
    CreateRuleset: {
        name: string;
        enabled?: boolean;
        /** Up to 50 string pairs. Set a key to null to unset it. */
        metadata?: {
            [key: string]: string | null;
        };
    };
    UpdateRuleset: {
        name?: string;
        enabled?: boolean;
        /** Up to 50 string pairs. Set a key to null to unset it. */
        metadata?: {
            [key: string]: string | null;
        };
    };
    RuleList: {
        object: "list";
        data: Array<Schemas["Rule"]>;
        next_page_url: string | null;
        previous_page_url: string | null;
    };
    Rule: {
        id: string;
        object: "rule";
        ruleset: string;
        name: string;
        position: number;
        enabled: boolean;
        /** Groups of conditions (OR across groups, AND within). See the rules guide. */
        conditions: {
            [key: string]: unknown;
        };
        /** { type: "skip" | "email" | "set_category" | "set_category_group" | "clear_category" | "set_merchant" | "set_description" | "set_note" | "add_tag", value? } */
        action: {
            [key: string]: unknown;
        };
        /** Up to 50 string pairs. Set a key to null in an update to unset it. */
        metadata: {
            [key: string]: string;
        } | null;
        livemode: boolean;
        created: string;
        updated: string;
    };
    CreateRule: {
        name: string;
        conditions: {
            groups: Array<{
                conditions: Array<{
                    field:
                        | "merchantName"
                        | "description"
                        | "amount"
                        | "signedAmount"
                        | "direction"
                        | "category"
                        | "subcategory"
                        | "customCategoryGroup"
                        | "class"
                        | "accountId"
                        | "accountName"
                        | "reference"
                        | "merchantCategoryCode"
                        | "currency"
                        | "dayOfMonth"
                        | "dayOfWeek";
                    operator:
                        | "contains"
                        | "does_not_contain"
                        | "equals"
                        | "starts_with"
                        | "ends_with"
                        | "matches_glob"
                        | "does_not_match_glob"
                        | "is_empty"
                        | "is_not_empty"
                        | "gt"
                        | "lt"
                        | "eq"
                        | "between"
                        | "is"
                        | "is_not"
                        | "is_in"
                        | "is_not_in";
                    value?: string | Array<string>;
                }>;
            }>;
        };
        action:
            | {
                  type: "skip";
              }
            | {
                  type: "email";
              }
            | {
                  type: "set_category";
                  value: string;
              }
            | {
                  type: "set_category_group";
                  value: string;
              }
            | {
                  type: "clear_category";
              }
            | {
                  type: "set_merchant";
                  value: string;
              }
            | {
                  type: "set_description";
                  value: string;
              }
            | {
                  type: "set_note";
                  value: string;
              }
            | {
                  type: "add_tag";
                  value: string;
              };
        enabled?: boolean;
        /** Up to 50 string pairs. Set a key to null to unset it. */
        metadata?: {
            [key: string]: string | null;
        };
    };
    ReorderRules: {
        rules: Array<string>;
    };
    RulePreviewList: {
        object: "list";
        data: Array<Schemas["RulePreviewRow"]>;
        next_page_url: string | null;
        previous_page_url: string | null;
    };
    RulePreviewRow: {
        transaction: {
            id: string;
            date: string;
            description: string;
            amount: {
                amount: number;
                currency: string;
            } | null;
            merchant_name: string | null;
            provider_category: string | null;
        };
        actions: Array<{
            rule: string;
            rule_name: string;
            action: {
                [key: string]: unknown;
            };
        }>;
        skipped: boolean;
    };
    RulePreview: {
        account: string;
        limit?: number;
        from?: string;
        to?: string;
    };
    UpdateRule: {
        name?: string;
        conditions?: {
            groups: Array<{
                conditions: Array<{
                    field:
                        | "merchantName"
                        | "description"
                        | "amount"
                        | "signedAmount"
                        | "direction"
                        | "category"
                        | "subcategory"
                        | "customCategoryGroup"
                        | "class"
                        | "accountId"
                        | "accountName"
                        | "reference"
                        | "merchantCategoryCode"
                        | "currency"
                        | "dayOfMonth"
                        | "dayOfWeek";
                    operator:
                        | "contains"
                        | "does_not_contain"
                        | "equals"
                        | "starts_with"
                        | "ends_with"
                        | "matches_glob"
                        | "does_not_match_glob"
                        | "is_empty"
                        | "is_not_empty"
                        | "gt"
                        | "lt"
                        | "eq"
                        | "between"
                        | "is"
                        | "is_not"
                        | "is_in"
                        | "is_not_in";
                    value?: string | Array<string>;
                }>;
            }>;
        };
        action?:
            | {
                  type: "skip";
              }
            | {
                  type: "email";
              }
            | {
                  type: "set_category";
                  value: string;
              }
            | {
                  type: "set_category_group";
                  value: string;
              }
            | {
                  type: "clear_category";
              }
            | {
                  type: "set_merchant";
                  value: string;
              }
            | {
                  type: "set_description";
                  value: string;
              }
            | {
                  type: "set_note";
                  value: string;
              }
            | {
                  type: "add_tag";
                  value: string;
              };
        enabled?: boolean;
        /** Up to 50 string pairs. Set a key to null to unset it. */
        metadata?: {
            [key: string]: string | null;
        };
    };
    SetSyncRulesets: {
        rulesets: Array<string>;
    };
}
export type Account = Schemas["Account"];
export type Scope = Schemas["Scope"];
export type RedbarkErrorBody = Schemas["Error"];
export type ApiKeyList = Schemas["ApiKeyList"];
export type ApiKey = Schemas["ApiKey"];
export type CreateApiKey = Schemas["CreateApiKey"];
export type UpdateApiKey = Schemas["UpdateApiKey"];
export type ConnectionList = Schemas["ConnectionList"];
export type Connection = Schemas["Connection"];
export type AccountItem = Schemas["AccountItem"];
export type ConsentList = Schemas["ConsentList"];
export type Consent = Schemas["Consent"];
export type AccountItemList = Schemas["AccountItemList"];
export type Balance = Schemas["Balance"];
export type Money = Schemas["Money"];
export type AccountDetails = Schemas["AccountDetails"];
export type BalanceList = Schemas["BalanceList"];
export type TransactionList = Schemas["TransactionList"];
export type Transaction = Schemas["Transaction"];
export type HoldingList = Schemas["HoldingList"];
export type Holding = Schemas["Holding"];
export type HoldingPosition = Schemas["HoldingPosition"];
export type TradeList = Schemas["TradeList"];
export type Trade = Schemas["Trade"];
export type ProviderCategoryList = Schemas["ProviderCategoryList"];
export type ProviderCategory = Schemas["ProviderCategory"];
export type SyncList = Schemas["SyncList"];
export type Sync = Schemas["Sync"];
export type SyncRun = Schemas["SyncRun"];
export type CreateSync = Schemas["CreateSync"];
export type UpdateSync = Schemas["UpdateSync"];
export type Confirm = Schemas["Confirm"];
export type SyncRunList = Schemas["SyncRunList"];
export type CategoryMappingList = Schemas["CategoryMappingList"];
export type SetCategoryMappings = Schemas["SetCategoryMappings"];
export type CategoryList = Schemas["CategoryList"];
export type Category = Schemas["Category"];
export type CreateCategory = Schemas["CreateCategory"];
export type UpdateCategory = Schemas["UpdateCategory"];
export type ClaimResult = Schemas["ClaimResult"];
export type SetCategorySources = Schemas["SetCategorySources"];
export type EventDestinationList = Schemas["EventDestinationList"];
export type EventDestination = Schemas["EventDestination"];
export type CreateEventDestination = Schemas["CreateEventDestination"];
export type UpdateEventDestination = Schemas["UpdateEventDestination"];
export type Event = Schemas["Event"];
export type EventList = Schemas["EventList"];
export type LinkSession = Schemas["LinkSession"];
export type CreateLinkSession = Schemas["CreateLinkSession"];
export type Reauthorize = Schemas["Reauthorize"];
export type InstitutionList = Schemas["InstitutionList"];
export type Institution = Schemas["Institution"];
export type DestinationLink = Schemas["DestinationLink"];
export type CreateDestinationLink = Schemas["CreateDestinationLink"];
export type DestinationList = Schemas["DestinationList"];
export type Destination = Schemas["Destination"];
export type CreateDestination = Schemas["CreateDestination"];
export type UpdateDestination = Schemas["UpdateDestination"];
export type DestinationResourceList = Schemas["DestinationResourceList"];
export type DestinationResource = Schemas["DestinationResource"];
export type RulesetList = Schemas["RulesetList"];
export type Ruleset = Schemas["Ruleset"];
export type CreateRuleset = Schemas["CreateRuleset"];
export type UpdateRuleset = Schemas["UpdateRuleset"];
export type RuleList = Schemas["RuleList"];
export type Rule = Schemas["Rule"];
export type CreateRule = Schemas["CreateRule"];
export type ReorderRules = Schemas["ReorderRules"];
export type RulePreviewList = Schemas["RulePreviewList"];
export type RulePreviewRow = Schemas["RulePreviewRow"];
export type RulePreview = Schemas["RulePreview"];
export type UpdateRule = Schemas["UpdateRule"];
export type SetSyncRulesets = Schemas["SetSyncRulesets"];
export interface Operations {
    /** The account behind the credential: plan, entitlements, usage, plan fit, billing details and timezone. API key calls also include the key and its scopes; OAuth calls return key as null. */
    get_me: { input: Record<string, never>; output: Schemas["Account"] };
    /** Every API key on the account, most recently created first. Secrets are never included; a secret is only ever returned once, on creation or rotation. */
    list_api_keys: {
        input: {
            query?: {
                /** 1 to 100, default 20. For more results follow next_page_url instead of raising limit. Ignored when page is set. */
                limit?: number;
                /** Opaque token from next_page_url / previous_page_url. Filters are locked to the first call of a walk; changing them while paging is rejected. */
                page?: string;
            };
        };
        output: Schemas["ApiKeyList"];
    };
    /** Creates a restricted key. Scopes are required and must be a subset of the calling key's scopes. The secret is returned once, in this response only. */
    create_api_key: {
        input: { body: Schemas["CreateApiKey"] };
        output: Schemas["ApiKey"];
    };
    /** Retrieves one API key by id. The secret is never included; it is shown only once, on creation or rotation. */
    get_api_key: {
        input: {
            path: {
                /** The id of the object. */ id: string;
            };
        };
        output: Schemas["ApiKey"];
    };
    /** Rename or change metadata. Scopes are immutable after creation; rotate or create a new key instead. */
    update_api_key: {
        input: {
            path: {
                /** The id of the object. */ id: string;
            };
            body?: Schemas["UpdateApiKey"];
        };
        output: Schemas["ApiKey"];
    };
    /** Revokes the key immediately; it stops authenticating right away. Revoking an already-revoked key is a no-op. */
    revoke_api_key: {
        input: {
            path: {
                /** The id of the object. */ id: string;
            };
        };
        output: {
            id: string;
            object: "api_key";
            deleted: true;
        };
    };
    /** Mints a replacement with the same name, scopes, allowlist and expiry and returns its secret once. The old key keeps working until the grace period ends (max 7 days). Optional JSON body `{ "grace": "7d" }`. */
    rotate_api_key: {
        input: {
            path: {
                /** The id of the object. */ id: string;
            };
        };
        output: Schemas["ApiKey"];
    };
    /** Bank and brokerage connections on the account, newest first. Filter by `status` (repeat with `status[]=` for several) or `provider`. */
    list_connections: {
        input: {
            query?: {
                /** 1 to 100, default 20. For more results follow next_page_url instead of raising limit. Ignored when page is set. */
                limit?: number;
                /** Opaque token from next_page_url / previous_page_url. Filters are locked to the first call of a walk; changing them while paging is rejected. */
                page?: string;
                /** Related objects to expand inline. Repeat the parameter for more than one; see each resource for its includes. */
                "include[]"?: string | Array<string>;
                /** Filter by computed status; repeat with status[]= for several */
                status?: string | Array<string>;
                /** Filter by provider: fiskil, akahu, plaid, snaptrade or documents */
                provider?: string;
            };
        };
        output: Schemas["ConnectionList"];
    };
    /** Retrieves one connection by id, with its computed status. Pass `include[]=accounts` to embed its accounts. */
    get_connection: {
        input: {
            path: {
                /** The id of the object. */ id: string;
            };
            query?: {
                /** Related objects to expand inline. Repeat the parameter for more than one; see each resource for its includes. */
                "include[]"?: string | Array<string>;
            };
        };
        output: Schemas["Connection"];
    };
    /** Withdraws consent at the provider, disables dependent syncs, and queues the data deletion. Fiskil revokes the consent, SnapTrade deregisters the brokerage authorisation, and Akahu revokes the authorisation for this one bank only; other New Zealand banks on the same Akahu account keep working. Emits `connection.revoked`. */
    revoke_connection: {
        input: {
            path: {
                /** The id of the object. */ id: string;
            };
        };
        output: {
            id: string;
            object: "connection";
            deleted: true;
        };
    };
    /** CDR consent arrangements (and their brokerage and NZ equivalents), newest first. */
    list_consents: {
        input: {
            query?: {
                /** 1 to 100, default 20. For more results follow next_page_url instead of raising limit. Ignored when page is set. */
                limit?: number;
                /** Opaque token from next_page_url / previous_page_url. Filters are locked to the first call of a walk; changing them while paging is rejected. */
                page?: string;
                /** Filter to consents on this connection */
                connection?: string;
            };
        };
        output: Schemas["ConsentList"];
    };
    /** Retrieves one consent arrangement by id. */
    get_consent: {
        input: {
            path: {
                /** The id of the object. */ id: string;
            };
        };
        output: Schemas["Consent"];
    };
    /** Accounts across every connection, newest first. Filter to one connection with `connection`. */
    list_accounts: {
        input: {
            query?: {
                /** 1 to 100, default 20. For more results follow next_page_url instead of raising limit. Ignored when page is set. */
                limit?: number;
                /** Opaque token from next_page_url / previous_page_url. Filters are locked to the first call of a walk; changing them while paging is rejected. */
                page?: string;
                /** Filter to accounts on this connection */
                connection?: string;
            };
        };
        output: Schemas["AccountItemList"];
    };
    /** Retrieves one account by id: its identity, type and currency. Balances and details are separate endpoints. */
    get_account: {
        input: {
            path: {
                /** The id of the object. */ id: string;
            };
        };
        output: Schemas["AccountItem"];
    };
    /** Banking accounts only. Pass the `account` field with an acct_ id whose `category` from list_accounts is `banking`; use list_holdings for brokerage accounts. May be served from the provider-specific connection gateway cache. When Redbark caching is disabled, Fiskil live refreshes are limited to once per account every 15 minutes; earlier requests return `429 balance_refresh_limited` with `Retry-After`. Never written to Redbark database or logs. */
    get_account_balance: {
        input: {
            path: {
                /** A banking acct_ id returned by list_accounts. Brokerage accounts do not have balances or banking details. */
                account: string;
            };
        };
        output: Schemas["Balance"];
    };
    /** Product name, rates, fees, features and loan details as the bank reports them. Pass the `account` field with a banking acct_ id returned by list_accounts; brokerage accounts are not supported. */
    get_account_details: {
        input: {
            path: {
                /** A banking acct_ id returned by list_accounts. Brokerage accounts do not have balances or banking details. */
                account: string;
            };
        };
        output: Schemas["AccountDetails"];
    };
    /** The bulk form of get_account_balance: pass one or more `account` query parameters (banking acct_ ids from list_accounts) and get every balance back in one call, in the order requested. Each item carries its own freshness, so a stale or unavailable read on one account never blocks the rest. May be served from the provider-specific connection gateway cache. Never written to Redbark database or logs. */
    list_balances: {
        input: {
            query?: {
                /** Required. A banking acct_ id returned by list_accounts. Repeat the parameter for up to 100 accounts in one call; duplicates are collapsed. */
                account?: string | Array<string>;
            };
        };
        output: Schemas["BalanceList"];
    };
    /** Reads exactly one banking or Documents account, newest first. First call: pass `account` (not accountId or connectionId), optional `from`/`to`, and limit at most 100. Later pages: pass the opaque `page` token instead of offset. `from` must not be after `to`; banking history is limited to about 7 years. Omitting `from` restricts results to the last 30 days; pass it explicitly for older history, including imported Documents rows. Amounts are integer minor units; `category` is the user category the transaction resolves to. Transactions include provider-supplied `reference` and `extended_description`, each null when unavailable. When the 5,000 row ceiling is hit the response carries `X-Redbark-Truncated: true` and a non-null next_page_url. */
    list_transactions: {
        input: {
            query?: {
                /** 1 to 100, default 20. For more results follow next_page_url instead of raising limit. Ignored when page is set. */
                limit?: number;
                /** Opaque token from next_page_url / previous_page_url. Filters are locked to the first call of a walk; changing them while paging is rejected. */
                page?: string;
                /** Exactly one banking or Documents acct_ id returned by list_accounts. Required unless page is set. Do not pass a connection id, accountId, connectionId, accounts, or offset. */
                account?: string;
                /** YYYY-MM-DD or RFC 3339 with timezone; inclusive and must be on or before `to`. Defaults to 30 days ago. For banking accounts, do not request more than 7 years; Documents imports have no history floor. A bare YYYY-MM-DD is a calendar date in the user timezone (the same timezone used to render the returned `date` field); an RFC 3339 value is an instant. */
                from?: string;
                /** YYYY-MM-DD or RFC 3339 with timezone; inclusive and must be on or after `from`. A bare YYYY-MM-DD is a calendar date in the user timezone (the same timezone used to render the returned `date` field); an RFC 3339 value is an instant. */
                to?: string;
                /** Include pending (not yet settled) transactions; default false */
                include_pending?: "true" | "false";
            };
        };
        output: Schemas["TransactionList"];
    };
    /** Looks the transaction up by provider id within the given account and date window (defaults to the last 30 days). Requires `account`. Includes pending transactions and provider-supplied `reference` and `extended_description`, each null when unavailable. Searches at most 5,000 provider rows within a bounded page budget. If the search cannot confirm absence within that budget, returns 400 transaction_search_incomplete: narrow the from/to date range and retry. Returns 404 only when the valid window is exhausted without a match, or the transaction/account scope is invalid. */
    get_transaction: {
        input: {
            path: {
                /** The id of the object. */ id: string;
            };
            query: {
                /** Required. The acct_ id to read. */ account: string;
                /** YYYY-MM-DD or RFC 3339; inclusive. A bare YYYY-MM-DD is a calendar date in the user timezone (matching the returned `date` field); an RFC 3339 value is an instant. */
                from?: string;
                /** YYYY-MM-DD or RFC 3339; inclusive. A bare YYYY-MM-DD is a calendar date in the user timezone (matching the returned `date` field); an RFC 3339 value is an instant. */
                to?: string;
            };
        };
        output: Schemas["Transaction"];
    };
    /** Live positions for one brokerage account. */
    list_holdings: {
        input: {
            query: {
                /** 1 to 100, default 20. For more results follow next_page_url instead of raising limit. Ignored when page is set. */
                limit?: number;
                /** Opaque token from next_page_url / previous_page_url. Filters are locked to the first call of a walk; changing them while paging is rejected. */
                page?: string;
                /** Required. The acct_ id to read. */
                account: string;
            };
        };
        output: Schemas["HoldingList"];
    };
    /** Executed trades for one brokerage account, newest first. */
    list_trades: {
        input: {
            query: {
                /** 1 to 100, default 20. For more results follow next_page_url instead of raising limit. Ignored when page is set. */
                limit?: number;
                /** Opaque token from next_page_url / previous_page_url. Filters are locked to the first call of a walk; changing them while paging is rejected. */
                page?: string;
                /** Required. The acct_ id to read. */
                account: string;
                /** YYYY-MM-DD or RFC 3339; inclusive */
                from?: string;
                /** YYYY-MM-DD or RFC 3339; inclusive */
                to?: string;
            };
        };
        output: Schemas["TradeList"];
    };
    /** The fixed category vocabulary banks and enrichment assign to transactions (what v1 served at /categories). Subcategories carry their parent. Not paginated. */
    list_provider_categories: {
        input: {
            query?: {
                /** Provider whose vocabulary to label the results with; default cdr */
                provider?: string;
            };
        };
        output: Schemas["ProviderCategoryList"];
    };
    /** Syncs on the account, newest first. Filter by `status` (repeat with `status[]=` for several), `enabled` or `destination`; pass `include[]=latest_run` to embed each sync's most recent run. */
    list_syncs: {
        input: {
            query?: {
                /** 1 to 100, default 20. For more results follow next_page_url instead of raising limit. Ignored when page is set. */
                limit?: number;
                /** Opaque token from next_page_url / previous_page_url. Filters are locked to the first call of a walk; changing them while paging is rejected. */
                page?: string;
                /** Related objects to expand inline. Repeat the parameter for more than one; see each resource for its includes. */
                "include[]"?: string | Array<string>;
                /** Filter by computed status; repeat with status[]= for several */
                status?: string | Array<string>;
                /** Filter to enabled or disabled syncs */
                enabled?: "true" | "false";
                /** Filter to syncs writing to this destination */
                destination?: string;
            };
        };
        output: Schemas["SyncList"];
    };
    /** Creates a sync from accounts to a destination and queues its first run. The destination must be active (have a target); YNAB needs account_mappings; brokerage accounts need a Sheets destination. One sync per destination. */
    create_sync: {
        input: { body: Schemas["CreateSync"] };
        output: Schemas["Sync"];
    };
    /** Retrieves one sync by id. Pass `include[]=latest_run` to embed its most recent run. */
    get_sync: {
        input: {
            path: {
                /** The id of the object. */ id: string;
            };
            query?: {
                /** Related objects to expand inline. Repeat the parameter for more than one; see each resource for its includes. */
                "include[]"?: string | Array<string>;
            };
        };
        output: Schemas["Sync"];
    };
    /** Partial update: name, enabled, accounts, account mappings, options and metadata. Destination and type are fixed; create a new sync to change them. */
    update_sync: {
        input: {
            path: {
                /** The id of the object. */ id: string;
            };
            body?: Schemas["UpdateSync"];
        };
        output: Schemas["Sync"];
    };
    /** Partial update: name, enabled, accounts, account mappings, options and metadata. Destination and type are fixed; create a new sync to change them. */
    patch_sync: {
        input: {
            path: {
                /** The id of the object. */ id: string;
            };
            body?: Schemas["UpdateSync"];
        };
        output: Schemas["Sync"];
    };
    /** Removes the sync and its run history. Rulesets and destinations are left in place. */
    delete_sync: {
        input: {
            path: {
                /** The id of the object. */ id: string;
            };
        };
        output: {
            id: string;
            object: "sync";
            deleted: true;
        };
    };
    /** Queues a run, or joins the already scheduled logical job, and returns its latest run. Poll `GET /v2/sync_runs/{id}` or subscribe to `sync_run.*` events. */
    run_sync: {
        input: {
            path: {
                /** The id of the object. */ id: string;
            };
        };
        output: Schemas["SyncRun"];
    };
    /** Rewinds the sync so the next run re-reads from `options.data_from`, then queues that run. Requires `{ "confirm": true }`. */
    resync_sync: {
        input: {
            path: {
                /** The id of the object. */ id: string;
            };
            body: Schemas["Confirm"];
        };
        output: Schemas["SyncRun"];
    };
    /** Runs from the last 90 days, newest first. */
    list_sync_runs: {
        input: {
            path: {
                /** The id of the object. */ id: string;
            };
            query?: {
                /** 1 to 100, default 20. For more results follow next_page_url instead of raising limit. Ignored when page is set. */
                limit?: number;
                /** Opaque token from next_page_url / previous_page_url. Filters are locked to the first call of a walk; changing them while paging is rejected. */
                page?: string;
                /** Filter by run status; repeat with status[]= for several */
                status?: string | Array<string>;
            };
        };
        output: Schemas["SyncRunList"];
    };
    /** Retrieves one sync run by id, with its status and any error. */
    get_sync_run: {
        input: {
            path: {
                /** The id of the object. */ id: string;
            };
        };
        output: Schemas["SyncRun"];
    };
    /** Only runs still `queued` can be cancelled; a run that has started returns 409 `run_not_cancellable`. */
    cancel_sync_run: {
        input: {
            path: {
                /** The id of the object. */ id: string;
            };
        };
        output: Schemas["SyncRun"];
    };
    /** How provider categories map onto destination categories for this sync (YNAB budget categories). */
    list_sync_category_mappings: {
        input: {
            path: {
                /** The id of the object. */ id: string;
            };
        };
        output: Schemas["CategoryMappingList"];
    };
    /** Replaces the full set of provider-to-destination category mappings for this sync. The sync must have a destination; each source category can appear at most once. */
    set_sync_category_mappings: {
        input: {
            path: {
                /** The id of the object. */ id: string;
            };
            body: Schemas["SetCategoryMappings"];
        };
        output: Schemas["CategoryMappingList"];
    };
    /** Your taxonomy: groups (parent null) and their categories, in display order. Seeds the default taxonomy on first use. Filters: `parent` (a group id, or `none` for groups only), `archived`. */
    list_categories: {
        input: {
            query?: {
                /** 1 to 100, default 20. For more results follow next_page_url instead of raising limit. Ignored when page is set. */
                limit?: number;
                /** Opaque token from next_page_url / previous_page_url. Filters are locked to the first call of a walk; changing them while paging is rejected. */
                page?: string;
                /** A group id to list its categories, or "none" to list groups only */
                parent?: string;
                /** Filter to archived or active entries */
                archived?: "true" | "false";
            };
        };
        output: Schemas["CategoryList"];
    };
    /** Omit `parent` to create a group; pass a group id to create a category inside it. */
    create_category: {
        input: { body: Schemas["CreateCategory"] };
        output: Schemas["Category"];
    };
    /** Drops every group, category and source claim and reseeds the default template. Requires `{ "confirm": true }`. */
    reset_categories: {
        input: { body: Schemas["Confirm"] };
        output: Schemas["CategoryList"];
    };
    /** Retrieves one group or category by id. */
    get_category: {
        input: {
            path: {
                /** The id of the object. */ id: string;
            };
        };
        output: Schemas["Category"];
    };
    /** Rename, recolour, reparent (categories only), reorder or archive. */
    update_category: {
        input: {
            path: {
                /** The id of the object. */ id: string;
            };
            body?: Schemas["UpdateCategory"];
        };
        output: Schemas["Category"];
    };
    /** Rename, recolour, reparent (categories only), reorder or archive. */
    patch_category: {
        input: {
            path: {
                /** The id of the object. */ id: string;
            };
            body?: Schemas["UpdateCategory"];
        };
        output: Schemas["Category"];
    };
    /** A group with categories returns 409 `category_has_children` unless `cascade=true`. Pass `reassign_to` to move this category's source claims onto another category; otherwise its sources fall back to the provider category. */
    delete_category: {
        input: {
            path: {
                /** The id of the object. */ id: string;
            };
            query?: {
                /** Required to delete a group that still has categories */
                cascade?: "true" | "false";
                /** Move this category's source claims onto another category id instead of releasing them */
                reassign_to?: string;
            };
        };
        output: {
            id: string;
            object: "category";
            deleted: true;
        };
    };
    /** Sets which provider categories route to this category. A source belongs to one category, so claiming it moves it; the response lists where each moved source came from. */
    set_category_sources: {
        input: {
            path: {
                /** The id of the object. */ id: string;
            };
            body: Schemas["SetCategorySources"];
        };
        output: Schemas["ClaimResult"];
    };
    /** Webhook endpoints registered to receive events, newest first. Signing secrets are never included. */
    list_event_destinations: {
        input: {
            query?: {
                /** 1 to 100, default 20. For more results follow next_page_url instead of raising limit. Ignored when page is set. */
                limit?: number;
                /** Opaque token from next_page_url / previous_page_url. Filters are locked to the first call of a walk; changing them while paging is rejected. */
                page?: string;
            };
        };
        output: Schemas["EventDestinationList"];
    };
    /** A webhook endpoint that receives signed thin events. The signing secret is returned in `webhook_endpoint.signing_secret` on create and rotate responses only (shown once); elsewhere it is null. Max 10 per account. */
    create_event_destination: {
        input: {
            query?: {
                /** Related objects to expand inline. Repeat the parameter for more than one; see each resource for its includes. */
                "include[]"?: string | Array<string>;
            };
            body: Schemas["CreateEventDestination"];
        };
        output: Schemas["EventDestination"];
    };
    /** Retrieves one event destination by id. The signing secret is never included. */
    get_event_destination: {
        input: {
            path: {
                /** The id of the object. */ id: string;
            };
        };
        output: Schemas["EventDestination"];
    };
    /** Rename, change the webhook url, enabled events or metadata. */
    update_event_destination: {
        input: {
            path: {
                /** The id of the object. */ id: string;
            };
            body?: Schemas["UpdateEventDestination"];
        };
        output: Schemas["EventDestination"];
    };
    /** Same as POST /event_destinations/{id}. */
    patch_event_destination: {
        input: {
            path: {
                /** The id of the object. */ id: string;
            };
            body?: Schemas["UpdateEventDestination"];
        };
        output: Schemas["EventDestination"];
    };
    /** Removes the event destination; no further events are delivered to it. */
    delete_event_destination: {
        input: {
            path: {
                /** The id of the object. */ id: string;
            };
        };
        output: {
            id: string;
            object: "event_destination";
            deleted: true;
        };
    };
    /** Resumes deliveries and clears the consecutive-failure count. */
    enable_event_destination: {
        input: {
            path: {
                /** The id of the object. */ id: string;
            };
        };
        output: Schemas["EventDestination"];
    };
    /** Stops deliveries without deleting the destination; it can be re-enabled at any time. */
    disable_event_destination: {
        input: {
            path: {
                /** The id of the object. */ id: string;
            };
        };
        output: Schemas["EventDestination"];
    };
    /** Emits `event_destination.ping` to this destination only and returns the event. */
    ping_event_destination: {
        input: {
            path: {
                /** The id of the object. */ id: string;
            };
        };
        output: Schemas["Event"];
    };
    /** Issues a new secret and keeps the previous one valid for 24 hours; during the overlap every delivery carries one `v1=` per active secret. The new secret is returned in `webhook_endpoint.signing_secret`. */
    rotate_event_destination_secret: {
        input: {
            path: {
                /** The id of the object. */ id: string;
            };
            query?: {
                /** Related objects to expand inline. Repeat the parameter for more than one; see each resource for its includes. */
                "include[]"?: string | Array<string>;
            };
        };
        output: Schemas["EventDestination"];
    };
    /** The last 30 days of events for resources this key can read, newest first. Filter with `type[]=` (exact types, families like `sync_run.*`, or `*` for all readable types). */
    list_events: {
        input: {
            query?: {
                /** 1 to 100, default 20. For more results follow next_page_url instead of raising limit. Ignored when page is set. */
                limit?: number;
                /** Opaque token from next_page_url / previous_page_url. Filters are locked to the first call of a walk; changing them while paging is rejected. */
                page?: string;
                /** Filter by event type, a family like sync_run.*, or * for all readable types; repeat with type[]= for several */
                type?: string | Array<string>;
                /** Filter to events about this object id (connection, sync, sync_run, destination, category, event_destination or account_item) */
                related_object?: string;
            };
        };
        output: Schemas["EventList"];
    };
    /** The full event with `data`, `changes` and its delivery attempts. */
    get_event: {
        input: {
            path: {
                /** The id of the object. */ id: string;
            };
        };
        output: Schemas["Event"];
    };
    /** Queues a fresh delivery to every subscribed destination within the 30 day window. Optional JSON body `{ "event_destination": "ed_…" }` limits it to one destination. */
    redeliver_event: {
        input: {
            path: {
                /** The id of the object. */ id: string;
            };
        };
        output: Schemas["Event"];
    };
    /** Mints a hosted consent flow. Send the user to `url`; they sign in to Redbark (same account as the key), complete the bank consent, and land on `return_url`. Poll `GET /v2/link_sessions/{id}` or subscribe to `connection.created`. Returns `403 subscription_required` when the account has no active trial or subscription, for every caller and for reauthorization too, `403 connection_limit` when the plan has no free connection slot (a reauthorization is exempt) and `403 professional_required` for a brokerage session on a plan without brokerage. The Redbark apps open the page with the one-time `start_token` sent as the `X-Redbark-Link-Start` header and return to their registered app link callback; API keys and third-party OAuth clients always sign in on the page and use an https `return_url`. */
    create_link_session: {
        input: { body: Schemas["CreateLinkSession"] };
        output: Schemas["LinkSession"];
    };
    /** Retrieves one link session by id, including its status and the connection it produced once completed. */
    get_link_session: {
        input: {
            path: {
                /** The id of the object. */ id: string;
            };
        };
        output: Schemas["LinkSession"];
    };
    /** Returns a link session bound to this connection. Completing it renews the existing connection in place: the connection keeps its id and its accounts, no new connection is created, and exactly one `connection.refreshed` event is emitted. Fiskil amends the same consent and resets its period, SnapTrade reconnects the same brokerage authorization, Akahu restores the same bank, and Plaid reopens Plaid Link in update mode on the same Item. A reauthorization takes no connection slot. Returns `404 resource_missing` when the connection no longer exists (for example once an expired consent has been deleted), in which case start a new link session instead, and `403 subscription_required` when the account has no active trial or subscription. */
    reauthorize_connection: {
        input: {
            path: {
                /** The id of the object. */ id: string;
            };
            body?: Schemas["Reauthorize"];
        };
        output: Schemas["LinkSession"];
    };
    /** Queues account discovery for the connection when it is active, so accounts the bank added or changed are picked up, and a run for every enabled sync that reads this connection (skipping any already running). Returns the queued sync runs; account discovery runs in the background and returns no run. */
    refresh_connection: {
        input: {
            path: {
                /** The id of the object. */ id: string;
            };
        };
        output: Schemas["SyncRunList"];
    };
    /** Banks and brokerages you can connect, across Fiskil (Australia), Akahu (New Zealand), Plaid (United States) and SnapTrade (brokerages). Filter by `provider`, `country`, `type` or `popular`, and search with `q`. Popular lists are sorted by `popular_rank`; everything else is sorted by name. Fiskil institutions report current availability. Akahu, Plaid and SnapTrade institutions have no availability feed, so they are listed as available with a null `status`. Plaid institutions are search-only: they are listed only when `q` has at least 2 characters, and without it `provider=plaid` or `country=US` returns an empty list. A provider whose directory cannot be loaded contributes no rows. Pass an institution `id` as `institution` when creating a link session for the same provider. */
    list_institutions: {
        input: {
            query?: {
                /** 1 to 100, default 20. For more results follow next_page_url instead of raising limit. Ignored when page is set. */
                limit?: number;
                /** Opaque token from next_page_url / previous_page_url. Filters are locked to the first call of a walk; changing them while paging is rejected. */
                page?: string;
                /** fiskil, akahu, plaid or snaptrade. Without provider, country or type, only fiskil is returned */
                provider?: string;
                /** ISO 3166-1 alpha-2 country code, for example AU, NZ or US. Brokerages have no country and never match. */
                country?: string;
                /** Filter by institution type */
                type?: "bank" | "brokerage";
                /** true lists only popular institutions, sorted by popular_rank; false lists the rest */
                popular?: "true" | "false";
                /** Search by institution name. Required, with at least 2 characters, to list Plaid institutions */
                q?: string;
            };
        };
        output: Schemas["InstitutionList"];
    };
    /** Hosted OAuth for Sheets, Notion, Airtable or YNAB. On completion a draft destination is created; set its target with `POST /v2/destinations/{id}` (list options at `GET /v2/destinations/{id}/resources`). */
    create_destination_link: {
        input: { body: Schemas["CreateDestinationLink"] };
        output: Schemas["DestinationLink"];
    };
    /** Retrieves one destination link by id, including its status and the draft destination it produced once completed. */
    get_destination_link: {
        input: {
            path: {
                /** The id of the object. */ id: string;
            };
        };
        output: Schemas["DestinationLink"];
    };
    /** Destinations on the account, newest first. Filter by `type` (sheets, notion, airtable, ynab or webhook). */
    list_destinations: {
        input: {
            query?: {
                /** 1 to 100, default 20. For more results follow next_page_url instead of raising limit. Ignored when page is set. */
                limit?: number;
                /** Opaque token from next_page_url / previous_page_url. Filters are locked to the first call of a walk; changing them while paging is rejected. */
                page?: string;
                /** Filter by destination type: sheets, notion, airtable, ynab or webhook */
                type?: string;
            };
        };
        output: Schemas["DestinationList"];
    };
    /** Webhook destinations are created directly. Sheets, Notion, Airtable and YNAB go through `POST /v2/destination_links`. The signing secret is returned in `config.signing_secret` on create and rotate responses only (shown once); elsewhere it is null. */
    create_destination: {
        input: {
            query?: {
                /** Related objects to expand inline. Repeat the parameter for more than one; see each resource for its includes. */
                "include[]"?: string | Array<string>;
            };
            body: Schemas["CreateDestination"];
        };
        output: Schemas["Destination"];
    };
    /** Retrieves one destination by id, with its status and target. */
    get_destination: {
        input: {
            path: {
                /** The id of the object. */ id: string;
            };
        };
        output: Schemas["Destination"];
    };
    /** Rename, change the target (spreadsheet/sheet, database, base/table, budget, or webhook url) or metadata. Setting the target on a draft destination makes it active. */
    update_destination: {
        input: {
            path: {
                /** The id of the object. */ id: string;
            };
            body?: Schemas["UpdateDestination"];
        };
        output: Schemas["Destination"];
    };
    /** Rename, change the target (spreadsheet/sheet, database, base/table, budget, or webhook url) or metadata. Setting the target on a draft destination makes it active. */
    patch_destination: {
        input: {
            path: {
                /** The id of the object. */ id: string;
            };
            body?: Schemas["UpdateDestination"];
        };
        output: Schemas["Destination"];
    };
    /** Removes the destination; syncs that only wrote here are deleted too. 409 `destination_in_use` while a run is writing to it. */
    delete_destination: {
        input: {
            path: {
                /** The id of the object. */ id: string;
            };
        };
        output: {
            id: string;
            object: "destination";
            deleted: true;
        };
    };
    /** Webhook destinations only. Issues a new signing secret, returned in `config.signing_secret` on this response only. */
    rotate_destination_secret: {
        input: {
            path: {
                /** The id of the object. */ id: string;
            };
            query?: {
                /** Related objects to expand inline. Repeat the parameter for more than one; see each resource for its includes. */
                "include[]"?: string | Array<string>;
            };
        };
        output: Schemas["Destination"];
    };
    /** Clears the consecutive-failure count and resumes writes to the destination. */
    enable_destination: {
        input: {
            path: {
                /** The id of the object. */ id: string;
            };
        };
        output: Schemas["Destination"];
    };
    /** Spreadsheets and sheets (Sheets), databases (Notion), bases and tables (Airtable), budgets, accounts and categories (YNAB). `type` narrows; `parent` scopes to a spreadsheet, base or budget. Live from the provider. */
    list_destination_resources: {
        input: {
            path: {
                /** The id of the object. */ id: string;
            };
            query?: {
                /** Narrow to one resource type */
                type?:
                    | "spreadsheet"
                    | "sheet"
                    | "database"
                    | "base"
                    | "table"
                    | "budget"
                    | "account"
                    | "category";
                /** Scope to a spreadsheet, base or budget id (required for sheet, table, account or category) */
                parent?: string;
            };
        };
        output: Schemas["DestinationResourceList"];
    };
    /** Rulesets on the account, newest first. */
    list_rulesets: {
        input: {
            query?: {
                /** 1 to 100, default 20. For more results follow next_page_url instead of raising limit. Ignored when page is set. */
                limit?: number;
                /** Opaque token from next_page_url / previous_page_url. Filters are locked to the first call of a walk; changing them while paging is rejected. */
                page?: string;
            };
        };
        output: Schemas["RulesetList"];
    };
    /** Creates an empty, enabled ruleset. Attach it to a sync with POST /v2/syncs/{id}/rulesets, then add rules. */
    create_ruleset: {
        input: { body: Schemas["CreateRuleset"] };
        output: Schemas["Ruleset"];
    };
    /** Retrieves one ruleset by id, with its rule count and the syncs it is attached to. */
    get_ruleset: {
        input: {
            path: {
                /** The id of the object. */ id: string;
            };
        };
        output: Schemas["Ruleset"];
    };
    /** Rename, enable/disable or change metadata. */
    update_ruleset: {
        input: {
            path: {
                /** The id of the object. */ id: string;
            };
            body?: Schemas["UpdateRuleset"];
        };
        output: Schemas["Ruleset"];
    };
    /** Same as POST /rulesets/{id}. */
    patch_ruleset: {
        input: {
            path: {
                /** The id of the object. */ id: string;
            };
            body?: Schemas["UpdateRuleset"];
        };
        output: Schemas["Ruleset"];
    };
    /** Rules and sync attachments go with it. */
    delete_ruleset: {
        input: {
            path: {
                /** The id of the object. */ id: string;
            };
        };
        output: {
            id: string;
            object: "ruleset";
            deleted: true;
        };
    };
    /** Optional JSON body `{ "name": "…" }`. */
    duplicate_ruleset: {
        input: {
            path: {
                /** The id of the object. */ id: string;
            };
        };
        output: Schemas["Ruleset"];
    };
    /** The rules in this ruleset, in evaluation order (position). Rules run top to bottom; the first match wins. */
    list_ruleset_rules: {
        input: {
            path: {
                /** The id of the object. */ id: string;
            };
        };
        output: Schemas["RuleList"];
    };
    /** Up to 50 rules per ruleset; new rules go last. */
    create_rule: {
        input: {
            path: {
                /** The id of the object. */ id: string;
            };
            body: Schemas["CreateRule"];
        };
        output: Schemas["Rule"];
    };
    /** Pass every rule id in the ruleset, in the desired order. */
    reorder_ruleset_rules: {
        input: {
            path: {
                /** The id of the object. */ id: string;
            };
            body: Schemas["ReorderRules"];
        };
        output: Schemas["RuleList"];
    };
    /** Dry run: evaluates the ruleset against recent transactions of one account and returns what each rule would do. Nothing is written. Heavy tier. */
    preview_ruleset: {
        input: {
            path: {
                /** The id of the object. */ id: string;
            };
            body: Schemas["RulePreview"];
        };
        output: Schemas["RulePreviewList"];
    };
    /** Retrieves one rule by id, with its conditions and action. */
    get_rule: {
        input: {
            path: {
                /** The id of the object. */ id: string;
            };
        };
        output: Schemas["Rule"];
    };
    /** Rename, change conditions, action, enabled state or metadata. Fields are replaced whole, not merged. */
    update_rule: {
        input: {
            path: {
                /** The id of the object. */ id: string;
            };
            body?: Schemas["UpdateRule"];
        };
        output: Schemas["Rule"];
    };
    /** Same as POST /rules/{id}. */
    patch_rule: {
        input: {
            path: {
                /** The id of the object. */ id: string;
            };
            body?: Schemas["UpdateRule"];
        };
        output: Schemas["Rule"];
    };
    /** Removes the rule from its ruleset; the remaining rules keep their order. */
    delete_rule: {
        input: {
            path: {
                /** The id of the object. */ id: string;
            };
        };
        output: {
            id: string;
            object: "rule";
            deleted: true;
        };
    };
    /** A sync has at most one ruleset; pass `[]` to detach. */
    attach_sync_ruleset: {
        input: {
            path: {
                /** The id of the object. */ id: string;
            };
            body: Schemas["SetSyncRulesets"];
        };
        output: Schemas["RulesetList"];
    };
}
export type OperationId = keyof Operations;
export type Input<K extends OperationId> = Operations[K]["input"];
export type Output<K extends OperationId> = Operations[K]["output"];
