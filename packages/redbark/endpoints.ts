// Generated from spec/openapi.json. Run pnpm generate; do not edit.
export const API_VERSION = "2026-10-01.wattle";
export const endpoints = {
    get_me: {
        method: "GET",
        path: "/me",
        scope: "none",
        tier: "cheap",
        parameters: [],
        bodyRequired: false,
        list: false,
    },
    list_api_keys: {
        method: "GET",
        path: "/api_keys",
        scope: "keys:write",
        tier: "cheap",
        parameters: [
            {
                name: "limit",
                location: "query",
                required: false,
                schema: {
                    type: "integer",
                    minimum: 1,
                    maximum: 100,
                },
            },
            {
                name: "page",
                location: "query",
                required: false,
                schema: {
                    type: "string",
                },
            },
        ],
        bodyRequired: false,
        list: true,
    },
    create_api_key: {
        method: "POST",
        path: "/api_keys",
        scope: "keys:write",
        tier: "mutating",
        parameters: [],
        bodyRequired: true,
        list: false,
    },
    get_api_key: {
        method: "GET",
        path: "/api_keys/{id}",
        scope: "keys:write",
        tier: "cheap",
        parameters: [
            {
                name: "id",
                location: "path",
                required: true,
                schema: {
                    type: "string",
                },
            },
        ],
        bodyRequired: false,
        list: false,
    },
    update_api_key: {
        method: "POST",
        path: "/api_keys/{id}",
        scope: "keys:write",
        tier: "mutating",
        parameters: [
            {
                name: "id",
                location: "path",
                required: true,
                schema: {
                    type: "string",
                },
            },
        ],
        bodyRequired: false,
        list: false,
    },
    revoke_api_key: {
        method: "DELETE",
        path: "/api_keys/{id}",
        scope: "keys:write",
        tier: "mutating",
        parameters: [
            {
                name: "id",
                location: "path",
                required: true,
                schema: {
                    type: "string",
                },
            },
        ],
        bodyRequired: false,
        list: false,
    },
    rotate_api_key: {
        method: "POST",
        path: "/api_keys/{id}/rotate",
        scope: "keys:write",
        tier: "mutating",
        parameters: [
            {
                name: "id",
                location: "path",
                required: true,
                schema: {
                    type: "string",
                },
            },
        ],
        bodyRequired: false,
        list: false,
    },
    list_connections: {
        method: "GET",
        path: "/connections",
        scope: "connections:read",
        tier: "cheap",
        parameters: [
            {
                name: "limit",
                location: "query",
                required: false,
                schema: {
                    type: "integer",
                    minimum: 1,
                    maximum: 100,
                },
            },
            {
                name: "page",
                location: "query",
                required: false,
                schema: {
                    type: "string",
                },
            },
            {
                name: "include[]",
                location: "query",
                required: false,
                schema: {
                    anyOf: [
                        {
                            type: "string",
                        },
                        {
                            type: "array",
                            items: {
                                type: "string",
                            },
                        },
                    ],
                },
            },
            {
                name: "status",
                location: "query",
                required: false,
                schema: {
                    anyOf: [
                        {
                            type: "string",
                        },
                        {
                            type: "array",
                            items: {
                                type: "string",
                            },
                        },
                    ],
                },
            },
            {
                name: "provider",
                location: "query",
                required: false,
                schema: {
                    type: "string",
                },
            },
        ],
        bodyRequired: false,
        list: true,
    },
    get_connection: {
        method: "GET",
        path: "/connections/{id}",
        scope: "connections:read",
        tier: "cheap",
        parameters: [
            {
                name: "id",
                location: "path",
                required: true,
                schema: {
                    type: "string",
                },
            },
            {
                name: "include[]",
                location: "query",
                required: false,
                schema: {
                    anyOf: [
                        {
                            type: "string",
                        },
                        {
                            type: "array",
                            items: {
                                type: "string",
                            },
                        },
                    ],
                },
            },
        ],
        bodyRequired: false,
        list: false,
    },
    revoke_connection: {
        method: "DELETE",
        path: "/connections/{id}",
        scope: "connections:write",
        tier: "mutating",
        parameters: [
            {
                name: "id",
                location: "path",
                required: true,
                schema: {
                    type: "string",
                },
            },
        ],
        bodyRequired: false,
        list: false,
    },
    list_consents: {
        method: "GET",
        path: "/consents",
        scope: "connections:read",
        tier: "cheap",
        parameters: [
            {
                name: "limit",
                location: "query",
                required: false,
                schema: {
                    type: "integer",
                    minimum: 1,
                    maximum: 100,
                },
            },
            {
                name: "page",
                location: "query",
                required: false,
                schema: {
                    type: "string",
                },
            },
            {
                name: "connection",
                location: "query",
                required: false,
                schema: {
                    type: "string",
                },
            },
        ],
        bodyRequired: false,
        list: true,
    },
    get_consent: {
        method: "GET",
        path: "/consents/{id}",
        scope: "connections:read",
        tier: "cheap",
        parameters: [
            {
                name: "id",
                location: "path",
                required: true,
                schema: {
                    type: "string",
                },
            },
        ],
        bodyRequired: false,
        list: false,
    },
    list_accounts: {
        method: "GET",
        path: "/accounts",
        scope: "data:read",
        tier: "cheap",
        parameters: [
            {
                name: "limit",
                location: "query",
                required: false,
                schema: {
                    type: "integer",
                    minimum: 1,
                    maximum: 100,
                },
            },
            {
                name: "page",
                location: "query",
                required: false,
                schema: {
                    type: "string",
                },
            },
            {
                name: "connection",
                location: "query",
                required: false,
                schema: {
                    type: "string",
                },
            },
        ],
        bodyRequired: false,
        list: true,
    },
    get_account: {
        method: "GET",
        path: "/accounts/{id}",
        scope: "data:read",
        tier: "cheap",
        parameters: [
            {
                name: "id",
                location: "path",
                required: true,
                schema: {
                    type: "string",
                },
            },
        ],
        bodyRequired: false,
        list: false,
    },
    get_account_balance: {
        method: "GET",
        path: "/accounts/{account}/balance",
        scope: "data:read",
        tier: "mid",
        parameters: [
            {
                name: "account",
                location: "path",
                required: true,
                schema: {
                    type: "string",
                    pattern: "^acct_[0-9A-Za-z]{1,22}$",
                },
            },
        ],
        bodyRequired: false,
        list: false,
    },
    get_account_details: {
        method: "GET",
        path: "/accounts/{account}/details",
        scope: "data:read",
        tier: "mid",
        parameters: [
            {
                name: "account",
                location: "path",
                required: true,
                schema: {
                    type: "string",
                    pattern: "^acct_[0-9A-Za-z]{1,22}$",
                },
            },
        ],
        bodyRequired: false,
        list: false,
    },
    list_balances: {
        method: "GET",
        path: "/balances",
        scope: "data:read",
        tier: "mid",
        parameters: [
            {
                name: "account",
                location: "query",
                required: false,
                schema: {
                    anyOf: [
                        {
                            type: "string",
                        },
                        {
                            type: "array",
                            items: {
                                type: "string",
                            },
                        },
                    ],
                },
            },
        ],
        bodyRequired: false,
        list: true,
    },
    list_transactions: {
        method: "GET",
        path: "/transactions",
        scope: "data:read",
        tier: "heavy",
        parameters: [
            {
                name: "limit",
                location: "query",
                required: false,
                schema: {
                    type: "integer",
                    minimum: 1,
                    maximum: 100,
                },
            },
            {
                name: "page",
                location: "query",
                required: false,
                schema: {
                    type: "string",
                },
            },
            {
                name: "account",
                location: "query",
                required: false,
                schema: {
                    type: "string",
                    pattern: "^acct_[0-9A-Za-z]{1,22}$",
                },
            },
            {
                name: "from",
                location: "query",
                required: false,
                schema: {
                    type: "string",
                    pattern:
                        "^\\d{4}-\\d{2}-\\d{2}(T\\d{2}:\\d{2}:\\d{2}(\\.\\d+)?(Z|[+-]\\d{2}:\\d{2}))?$",
                },
            },
            {
                name: "to",
                location: "query",
                required: false,
                schema: {
                    type: "string",
                    pattern:
                        "^\\d{4}-\\d{2}-\\d{2}(T\\d{2}:\\d{2}:\\d{2}(\\.\\d+)?(Z|[+-]\\d{2}:\\d{2}))?$",
                },
            },
            {
                name: "include_pending",
                location: "query",
                required: false,
                schema: {
                    type: "string",
                    enum: ["true", "false"],
                },
            },
        ],
        bodyRequired: false,
        list: true,
    },
    get_transaction: {
        method: "GET",
        path: "/transactions/{id}",
        scope: "data:read",
        tier: "heavy",
        parameters: [
            {
                name: "id",
                location: "path",
                required: true,
                schema: {
                    type: "string",
                },
            },
            {
                name: "account",
                location: "query",
                required: true,
                schema: {
                    type: "string",
                },
            },
            {
                name: "from",
                location: "query",
                required: false,
                schema: {
                    type: "string",
                },
            },
            {
                name: "to",
                location: "query",
                required: false,
                schema: {
                    type: "string",
                },
            },
        ],
        bodyRequired: false,
        list: false,
    },
    list_holdings: {
        method: "GET",
        path: "/holdings",
        scope: "data:read",
        tier: "heavy",
        parameters: [
            {
                name: "limit",
                location: "query",
                required: false,
                schema: {
                    type: "integer",
                    minimum: 1,
                    maximum: 100,
                },
            },
            {
                name: "page",
                location: "query",
                required: false,
                schema: {
                    type: "string",
                },
            },
            {
                name: "account",
                location: "query",
                required: true,
                schema: {
                    type: "string",
                },
            },
        ],
        bodyRequired: false,
        list: true,
    },
    list_trades: {
        method: "GET",
        path: "/trades",
        scope: "data:read",
        tier: "heavy",
        parameters: [
            {
                name: "limit",
                location: "query",
                required: false,
                schema: {
                    type: "integer",
                    minimum: 1,
                    maximum: 100,
                },
            },
            {
                name: "page",
                location: "query",
                required: false,
                schema: {
                    type: "string",
                },
            },
            {
                name: "account",
                location: "query",
                required: true,
                schema: {
                    type: "string",
                },
            },
            {
                name: "from",
                location: "query",
                required: false,
                schema: {
                    type: "string",
                },
            },
            {
                name: "to",
                location: "query",
                required: false,
                schema: {
                    type: "string",
                },
            },
        ],
        bodyRequired: false,
        list: true,
    },
    list_provider_categories: {
        method: "GET",
        path: "/provider_categories",
        scope: "data:read",
        tier: "cheap",
        parameters: [
            {
                name: "provider",
                location: "query",
                required: false,
                schema: {
                    type: "string",
                },
            },
        ],
        bodyRequired: false,
        list: true,
    },
    list_syncs: {
        method: "GET",
        path: "/syncs",
        scope: "syncs:read",
        tier: "cheap",
        parameters: [
            {
                name: "limit",
                location: "query",
                required: false,
                schema: {
                    type: "integer",
                    minimum: 1,
                    maximum: 100,
                },
            },
            {
                name: "page",
                location: "query",
                required: false,
                schema: {
                    type: "string",
                },
            },
            {
                name: "include[]",
                location: "query",
                required: false,
                schema: {
                    anyOf: [
                        {
                            type: "string",
                        },
                        {
                            type: "array",
                            items: {
                                type: "string",
                            },
                        },
                    ],
                },
            },
            {
                name: "status",
                location: "query",
                required: false,
                schema: {
                    anyOf: [
                        {
                            type: "string",
                        },
                        {
                            type: "array",
                            items: {
                                type: "string",
                            },
                        },
                    ],
                },
            },
            {
                name: "enabled",
                location: "query",
                required: false,
                schema: {
                    type: "string",
                    enum: ["true", "false"],
                },
            },
            {
                name: "destination",
                location: "query",
                required: false,
                schema: {
                    type: "string",
                },
            },
        ],
        bodyRequired: false,
        list: true,
    },
    create_sync: {
        method: "POST",
        path: "/syncs",
        scope: "syncs:write",
        tier: "mutating",
        parameters: [],
        bodyRequired: true,
        list: false,
    },
    get_sync: {
        method: "GET",
        path: "/syncs/{id}",
        scope: "syncs:read",
        tier: "cheap",
        parameters: [
            {
                name: "id",
                location: "path",
                required: true,
                schema: {
                    type: "string",
                },
            },
            {
                name: "include[]",
                location: "query",
                required: false,
                schema: {
                    anyOf: [
                        {
                            type: "string",
                        },
                        {
                            type: "array",
                            items: {
                                type: "string",
                            },
                        },
                    ],
                },
            },
        ],
        bodyRequired: false,
        list: false,
    },
    update_sync: {
        method: "POST",
        path: "/syncs/{id}",
        scope: "syncs:write",
        tier: "mutating",
        parameters: [
            {
                name: "id",
                location: "path",
                required: true,
                schema: {
                    type: "string",
                },
            },
        ],
        bodyRequired: false,
        list: false,
    },
    patch_sync: {
        method: "PATCH",
        path: "/syncs/{id}",
        scope: "syncs:write",
        tier: "mutating",
        parameters: [
            {
                name: "id",
                location: "path",
                required: true,
                schema: {
                    type: "string",
                },
            },
        ],
        bodyRequired: false,
        list: false,
    },
    delete_sync: {
        method: "DELETE",
        path: "/syncs/{id}",
        scope: "syncs:write",
        tier: "mutating",
        parameters: [
            {
                name: "id",
                location: "path",
                required: true,
                schema: {
                    type: "string",
                },
            },
        ],
        bodyRequired: false,
        list: false,
    },
    run_sync: {
        method: "POST",
        path: "/syncs/{id}/run",
        scope: "syncs:write",
        tier: "mutating",
        parameters: [
            {
                name: "id",
                location: "path",
                required: true,
                schema: {
                    type: "string",
                },
            },
        ],
        bodyRequired: false,
        list: false,
    },
    resync_sync: {
        method: "POST",
        path: "/syncs/{id}/resync",
        scope: "syncs:write",
        tier: "mutating",
        parameters: [
            {
                name: "id",
                location: "path",
                required: true,
                schema: {
                    type: "string",
                },
            },
        ],
        bodyRequired: true,
        list: false,
    },
    list_sync_runs: {
        method: "GET",
        path: "/syncs/{id}/runs",
        scope: "syncs:read",
        tier: "cheap",
        parameters: [
            {
                name: "id",
                location: "path",
                required: true,
                schema: {
                    type: "string",
                },
            },
            {
                name: "limit",
                location: "query",
                required: false,
                schema: {
                    type: "integer",
                    minimum: 1,
                    maximum: 100,
                },
            },
            {
                name: "page",
                location: "query",
                required: false,
                schema: {
                    type: "string",
                },
            },
            {
                name: "status",
                location: "query",
                required: false,
                schema: {
                    anyOf: [
                        {
                            type: "string",
                        },
                        {
                            type: "array",
                            items: {
                                type: "string",
                            },
                        },
                    ],
                },
            },
        ],
        bodyRequired: false,
        list: true,
    },
    get_sync_run: {
        method: "GET",
        path: "/sync_runs/{id}",
        scope: "syncs:read",
        tier: "cheap",
        parameters: [
            {
                name: "id",
                location: "path",
                required: true,
                schema: {
                    type: "string",
                },
            },
        ],
        bodyRequired: false,
        list: false,
    },
    cancel_sync_run: {
        method: "POST",
        path: "/sync_runs/{id}/cancel",
        scope: "syncs:write",
        tier: "mutating",
        parameters: [
            {
                name: "id",
                location: "path",
                required: true,
                schema: {
                    type: "string",
                },
            },
        ],
        bodyRequired: false,
        list: false,
    },
    list_sync_category_mappings: {
        method: "GET",
        path: "/syncs/{id}/category_mappings",
        scope: "syncs:read",
        tier: "cheap",
        parameters: [
            {
                name: "id",
                location: "path",
                required: true,
                schema: {
                    type: "string",
                },
            },
        ],
        bodyRequired: false,
        list: true,
    },
    set_sync_category_mappings: {
        method: "POST",
        path: "/syncs/{id}/category_mappings",
        scope: "syncs:write",
        tier: "mutating",
        parameters: [
            {
                name: "id",
                location: "path",
                required: true,
                schema: {
                    type: "string",
                },
            },
        ],
        bodyRequired: true,
        list: false,
    },
    list_categories: {
        method: "GET",
        path: "/categories",
        scope: "categories:read",
        tier: "cheap",
        parameters: [
            {
                name: "limit",
                location: "query",
                required: false,
                schema: {
                    type: "integer",
                    minimum: 1,
                    maximum: 100,
                },
            },
            {
                name: "page",
                location: "query",
                required: false,
                schema: {
                    type: "string",
                },
            },
            {
                name: "parent",
                location: "query",
                required: false,
                schema: {
                    type: "string",
                },
            },
            {
                name: "archived",
                location: "query",
                required: false,
                schema: {
                    type: "string",
                    enum: ["true", "false"],
                },
            },
        ],
        bodyRequired: false,
        list: true,
    },
    create_category: {
        method: "POST",
        path: "/categories",
        scope: "categories:write",
        tier: "mutating",
        parameters: [],
        bodyRequired: true,
        list: false,
    },
    reset_categories: {
        method: "POST",
        path: "/categories/reset",
        scope: "categories:write",
        tier: "mutating",
        parameters: [],
        bodyRequired: true,
        list: false,
    },
    get_category: {
        method: "GET",
        path: "/categories/{id}",
        scope: "categories:read",
        tier: "cheap",
        parameters: [
            {
                name: "id",
                location: "path",
                required: true,
                schema: {
                    type: "string",
                },
            },
        ],
        bodyRequired: false,
        list: false,
    },
    update_category: {
        method: "POST",
        path: "/categories/{id}",
        scope: "categories:write",
        tier: "mutating",
        parameters: [
            {
                name: "id",
                location: "path",
                required: true,
                schema: {
                    type: "string",
                },
            },
        ],
        bodyRequired: false,
        list: false,
    },
    patch_category: {
        method: "PATCH",
        path: "/categories/{id}",
        scope: "categories:write",
        tier: "mutating",
        parameters: [
            {
                name: "id",
                location: "path",
                required: true,
                schema: {
                    type: "string",
                },
            },
        ],
        bodyRequired: false,
        list: false,
    },
    delete_category: {
        method: "DELETE",
        path: "/categories/{id}",
        scope: "categories:write",
        tier: "mutating",
        parameters: [
            {
                name: "id",
                location: "path",
                required: true,
                schema: {
                    type: "string",
                },
            },
            {
                name: "cascade",
                location: "query",
                required: false,
                schema: {
                    type: "string",
                    enum: ["true", "false"],
                },
            },
            {
                name: "reassign_to",
                location: "query",
                required: false,
                schema: {
                    type: "string",
                },
            },
        ],
        bodyRequired: false,
        list: false,
    },
    set_category_sources: {
        method: "POST",
        path: "/categories/{id}/sources",
        scope: "categories:write",
        tier: "mutating",
        parameters: [
            {
                name: "id",
                location: "path",
                required: true,
                schema: {
                    type: "string",
                },
            },
        ],
        bodyRequired: true,
        list: false,
    },
    list_event_destinations: {
        method: "GET",
        path: "/event_destinations",
        scope: "events:write",
        tier: "cheap",
        parameters: [
            {
                name: "limit",
                location: "query",
                required: false,
                schema: {
                    type: "integer",
                    minimum: 1,
                    maximum: 100,
                },
            },
            {
                name: "page",
                location: "query",
                required: false,
                schema: {
                    type: "string",
                },
            },
        ],
        bodyRequired: false,
        list: true,
    },
    create_event_destination: {
        method: "POST",
        path: "/event_destinations",
        scope: "events:write",
        tier: "mutating",
        parameters: [
            {
                name: "include[]",
                location: "query",
                required: false,
                schema: {
                    anyOf: [
                        {
                            type: "string",
                        },
                        {
                            type: "array",
                            items: {
                                type: "string",
                            },
                        },
                    ],
                },
            },
        ],
        bodyRequired: true,
        list: false,
    },
    get_event_destination: {
        method: "GET",
        path: "/event_destinations/{id}",
        scope: "events:write",
        tier: "cheap",
        parameters: [
            {
                name: "id",
                location: "path",
                required: true,
                schema: {
                    type: "string",
                },
            },
        ],
        bodyRequired: false,
        list: false,
    },
    update_event_destination: {
        method: "POST",
        path: "/event_destinations/{id}",
        scope: "events:write",
        tier: "mutating",
        parameters: [
            {
                name: "id",
                location: "path",
                required: true,
                schema: {
                    type: "string",
                },
            },
        ],
        bodyRequired: false,
        list: false,
    },
    patch_event_destination: {
        method: "PATCH",
        path: "/event_destinations/{id}",
        scope: "events:write",
        tier: "mutating",
        parameters: [
            {
                name: "id",
                location: "path",
                required: true,
                schema: {
                    type: "string",
                },
            },
        ],
        bodyRequired: false,
        list: false,
    },
    delete_event_destination: {
        method: "DELETE",
        path: "/event_destinations/{id}",
        scope: "events:write",
        tier: "mutating",
        parameters: [
            {
                name: "id",
                location: "path",
                required: true,
                schema: {
                    type: "string",
                },
            },
        ],
        bodyRequired: false,
        list: false,
    },
    enable_event_destination: {
        method: "POST",
        path: "/event_destinations/{id}/enable",
        scope: "events:write",
        tier: "mutating",
        parameters: [
            {
                name: "id",
                location: "path",
                required: true,
                schema: {
                    type: "string",
                },
            },
        ],
        bodyRequired: false,
        list: false,
    },
    disable_event_destination: {
        method: "POST",
        path: "/event_destinations/{id}/disable",
        scope: "events:write",
        tier: "mutating",
        parameters: [
            {
                name: "id",
                location: "path",
                required: true,
                schema: {
                    type: "string",
                },
            },
        ],
        bodyRequired: false,
        list: false,
    },
    ping_event_destination: {
        method: "POST",
        path: "/event_destinations/{id}/ping",
        scope: "events:write",
        tier: "mutating",
        parameters: [
            {
                name: "id",
                location: "path",
                required: true,
                schema: {
                    type: "string",
                },
            },
        ],
        bodyRequired: false,
        list: false,
    },
    rotate_event_destination_secret: {
        method: "POST",
        path: "/event_destinations/{id}/rotate_secret",
        scope: "events:write",
        tier: "mutating",
        parameters: [
            {
                name: "id",
                location: "path",
                required: true,
                schema: {
                    type: "string",
                },
            },
            {
                name: "include[]",
                location: "query",
                required: false,
                schema: {
                    anyOf: [
                        {
                            type: "string",
                        },
                        {
                            type: "array",
                            items: {
                                type: "string",
                            },
                        },
                    ],
                },
            },
        ],
        bodyRequired: false,
        list: false,
    },
    list_events: {
        method: "GET",
        path: "/events",
        scope: "events:read",
        tier: "cheap",
        parameters: [
            {
                name: "limit",
                location: "query",
                required: false,
                schema: {
                    type: "integer",
                    minimum: 1,
                    maximum: 100,
                },
            },
            {
                name: "page",
                location: "query",
                required: false,
                schema: {
                    type: "string",
                },
            },
            {
                name: "type",
                location: "query",
                required: false,
                schema: {
                    anyOf: [
                        {
                            type: "string",
                        },
                        {
                            type: "array",
                            items: {
                                type: "string",
                            },
                        },
                    ],
                },
            },
            {
                name: "related_object",
                location: "query",
                required: false,
                schema: {
                    type: "string",
                },
            },
        ],
        bodyRequired: false,
        list: true,
    },
    get_event: {
        method: "GET",
        path: "/events/{id}",
        scope: "events:read",
        tier: "cheap",
        parameters: [
            {
                name: "id",
                location: "path",
                required: true,
                schema: {
                    type: "string",
                },
            },
        ],
        bodyRequired: false,
        list: false,
    },
    redeliver_event: {
        method: "POST",
        path: "/events/{id}/redeliver",
        scope: "events:write",
        tier: "mutating",
        parameters: [
            {
                name: "id",
                location: "path",
                required: true,
                schema: {
                    type: "string",
                },
            },
        ],
        bodyRequired: false,
        list: false,
    },
    create_link_session: {
        method: "POST",
        path: "/link_sessions",
        scope: "connections:write",
        tier: "mutating",
        parameters: [],
        bodyRequired: true,
        list: false,
    },
    get_link_session: {
        method: "GET",
        path: "/link_sessions/{id}",
        scope: "connections:write",
        tier: "cheap",
        parameters: [
            {
                name: "id",
                location: "path",
                required: true,
                schema: {
                    type: "string",
                },
            },
        ],
        bodyRequired: false,
        list: false,
    },
    reauthorize_connection: {
        method: "POST",
        path: "/connections/{id}/reauthorize",
        scope: "connections:write",
        tier: "mutating",
        parameters: [
            {
                name: "id",
                location: "path",
                required: true,
                schema: {
                    type: "string",
                },
            },
        ],
        bodyRequired: false,
        list: false,
    },
    refresh_connection: {
        method: "POST",
        path: "/connections/{id}/refresh",
        scope: "connections:write",
        tier: "mutating",
        parameters: [
            {
                name: "id",
                location: "path",
                required: true,
                schema: {
                    type: "string",
                },
            },
        ],
        bodyRequired: false,
        list: false,
    },
    list_institutions: {
        method: "GET",
        path: "/institutions",
        scope: "connections:read",
        tier: "cheap",
        parameters: [
            {
                name: "limit",
                location: "query",
                required: false,
                schema: {
                    type: "integer",
                    minimum: 1,
                    maximum: 100,
                },
            },
            {
                name: "page",
                location: "query",
                required: false,
                schema: {
                    type: "string",
                },
            },
            {
                name: "provider",
                location: "query",
                required: false,
                schema: {
                    type: "string",
                },
            },
            {
                name: "country",
                location: "query",
                required: false,
                schema: {
                    type: "string",
                    minLength: 2,
                    maxLength: 2,
                },
            },
            {
                name: "type",
                location: "query",
                required: false,
                schema: {
                    type: "string",
                    enum: ["bank", "brokerage"],
                },
            },
            {
                name: "popular",
                location: "query",
                required: false,
                schema: {
                    type: "string",
                    enum: ["true", "false"],
                },
            },
            {
                name: "q",
                location: "query",
                required: false,
                schema: {
                    type: "string",
                    maxLength: 100,
                },
            },
        ],
        bodyRequired: false,
        list: true,
    },
    create_destination_link: {
        method: "POST",
        path: "/destination_links",
        scope: "destinations:write",
        tier: "mutating",
        parameters: [],
        bodyRequired: true,
        list: false,
    },
    get_destination_link: {
        method: "GET",
        path: "/destination_links/{id}",
        scope: "destinations:write",
        tier: "cheap",
        parameters: [
            {
                name: "id",
                location: "path",
                required: true,
                schema: {
                    type: "string",
                },
            },
        ],
        bodyRequired: false,
        list: false,
    },
    list_destinations: {
        method: "GET",
        path: "/destinations",
        scope: "destinations:read",
        tier: "cheap",
        parameters: [
            {
                name: "limit",
                location: "query",
                required: false,
                schema: {
                    type: "integer",
                    minimum: 1,
                    maximum: 100,
                },
            },
            {
                name: "page",
                location: "query",
                required: false,
                schema: {
                    type: "string",
                },
            },
            {
                name: "type",
                location: "query",
                required: false,
                schema: {
                    type: "string",
                },
            },
        ],
        bodyRequired: false,
        list: true,
    },
    create_destination: {
        method: "POST",
        path: "/destinations",
        scope: "destinations:write",
        tier: "mutating",
        parameters: [
            {
                name: "include[]",
                location: "query",
                required: false,
                schema: {
                    anyOf: [
                        {
                            type: "string",
                        },
                        {
                            type: "array",
                            items: {
                                type: "string",
                            },
                        },
                    ],
                },
            },
        ],
        bodyRequired: true,
        list: false,
    },
    get_destination: {
        method: "GET",
        path: "/destinations/{id}",
        scope: "destinations:read",
        tier: "cheap",
        parameters: [
            {
                name: "id",
                location: "path",
                required: true,
                schema: {
                    type: "string",
                },
            },
        ],
        bodyRequired: false,
        list: false,
    },
    update_destination: {
        method: "POST",
        path: "/destinations/{id}",
        scope: "destinations:write",
        tier: "mutating",
        parameters: [
            {
                name: "id",
                location: "path",
                required: true,
                schema: {
                    type: "string",
                },
            },
        ],
        bodyRequired: false,
        list: false,
    },
    patch_destination: {
        method: "PATCH",
        path: "/destinations/{id}",
        scope: "destinations:write",
        tier: "mutating",
        parameters: [
            {
                name: "id",
                location: "path",
                required: true,
                schema: {
                    type: "string",
                },
            },
        ],
        bodyRequired: false,
        list: false,
    },
    delete_destination: {
        method: "DELETE",
        path: "/destinations/{id}",
        scope: "destinations:write",
        tier: "mutating",
        parameters: [
            {
                name: "id",
                location: "path",
                required: true,
                schema: {
                    type: "string",
                },
            },
        ],
        bodyRequired: false,
        list: false,
    },
    rotate_destination_secret: {
        method: "POST",
        path: "/destinations/{id}/rotate_secret",
        scope: "destinations:write",
        tier: "mutating",
        parameters: [
            {
                name: "id",
                location: "path",
                required: true,
                schema: {
                    type: "string",
                },
            },
            {
                name: "include[]",
                location: "query",
                required: false,
                schema: {
                    anyOf: [
                        {
                            type: "string",
                        },
                        {
                            type: "array",
                            items: {
                                type: "string",
                            },
                        },
                    ],
                },
            },
        ],
        bodyRequired: false,
        list: false,
    },
    enable_destination: {
        method: "POST",
        path: "/destinations/{id}/enable",
        scope: "destinations:write",
        tier: "mutating",
        parameters: [
            {
                name: "id",
                location: "path",
                required: true,
                schema: {
                    type: "string",
                },
            },
        ],
        bodyRequired: false,
        list: false,
    },
    list_destination_resources: {
        method: "GET",
        path: "/destinations/{id}/resources",
        scope: "destinations:read",
        tier: "mid",
        parameters: [
            {
                name: "id",
                location: "path",
                required: true,
                schema: {
                    type: "string",
                },
            },
            {
                name: "type",
                location: "query",
                required: false,
                schema: {
                    type: "string",
                    enum: [
                        "spreadsheet",
                        "sheet",
                        "database",
                        "base",
                        "table",
                        "budget",
                        "account",
                        "category",
                    ],
                },
            },
            {
                name: "parent",
                location: "query",
                required: false,
                schema: {
                    type: "string",
                },
            },
        ],
        bodyRequired: false,
        list: true,
    },
    list_rulesets: {
        method: "GET",
        path: "/rulesets",
        scope: "rules:read",
        tier: "cheap",
        parameters: [
            {
                name: "limit",
                location: "query",
                required: false,
                schema: {
                    type: "integer",
                    minimum: 1,
                    maximum: 100,
                },
            },
            {
                name: "page",
                location: "query",
                required: false,
                schema: {
                    type: "string",
                },
            },
        ],
        bodyRequired: false,
        list: true,
    },
    create_ruleset: {
        method: "POST",
        path: "/rulesets",
        scope: "rules:write",
        tier: "mutating",
        parameters: [],
        bodyRequired: true,
        list: false,
    },
    get_ruleset: {
        method: "GET",
        path: "/rulesets/{id}",
        scope: "rules:read",
        tier: "cheap",
        parameters: [
            {
                name: "id",
                location: "path",
                required: true,
                schema: {
                    type: "string",
                },
            },
        ],
        bodyRequired: false,
        list: false,
    },
    update_ruleset: {
        method: "POST",
        path: "/rulesets/{id}",
        scope: "rules:write",
        tier: "mutating",
        parameters: [
            {
                name: "id",
                location: "path",
                required: true,
                schema: {
                    type: "string",
                },
            },
        ],
        bodyRequired: false,
        list: false,
    },
    patch_ruleset: {
        method: "PATCH",
        path: "/rulesets/{id}",
        scope: "rules:write",
        tier: "mutating",
        parameters: [
            {
                name: "id",
                location: "path",
                required: true,
                schema: {
                    type: "string",
                },
            },
        ],
        bodyRequired: false,
        list: false,
    },
    delete_ruleset: {
        method: "DELETE",
        path: "/rulesets/{id}",
        scope: "rules:write",
        tier: "mutating",
        parameters: [
            {
                name: "id",
                location: "path",
                required: true,
                schema: {
                    type: "string",
                },
            },
        ],
        bodyRequired: false,
        list: false,
    },
    duplicate_ruleset: {
        method: "POST",
        path: "/rulesets/{id}/duplicate",
        scope: "rules:write",
        tier: "mutating",
        parameters: [
            {
                name: "id",
                location: "path",
                required: true,
                schema: {
                    type: "string",
                },
            },
        ],
        bodyRequired: false,
        list: false,
    },
    list_ruleset_rules: {
        method: "GET",
        path: "/rulesets/{id}/rules",
        scope: "rules:read",
        tier: "cheap",
        parameters: [
            {
                name: "id",
                location: "path",
                required: true,
                schema: {
                    type: "string",
                },
            },
        ],
        bodyRequired: false,
        list: true,
    },
    create_rule: {
        method: "POST",
        path: "/rulesets/{id}/rules",
        scope: "rules:write",
        tier: "mutating",
        parameters: [
            {
                name: "id",
                location: "path",
                required: true,
                schema: {
                    type: "string",
                },
            },
        ],
        bodyRequired: true,
        list: false,
    },
    reorder_ruleset_rules: {
        method: "POST",
        path: "/rulesets/{id}/rules/reorder",
        scope: "rules:write",
        tier: "mutating",
        parameters: [
            {
                name: "id",
                location: "path",
                required: true,
                schema: {
                    type: "string",
                },
            },
        ],
        bodyRequired: true,
        list: false,
    },
    preview_ruleset: {
        method: "POST",
        path: "/rulesets/{id}/preview",
        scope: "rules:read",
        tier: "heavy",
        parameters: [
            {
                name: "id",
                location: "path",
                required: true,
                schema: {
                    type: "string",
                },
            },
        ],
        bodyRequired: true,
        list: false,
    },
    get_rule: {
        method: "GET",
        path: "/rules/{id}",
        scope: "rules:read",
        tier: "cheap",
        parameters: [
            {
                name: "id",
                location: "path",
                required: true,
                schema: {
                    type: "string",
                },
            },
        ],
        bodyRequired: false,
        list: false,
    },
    update_rule: {
        method: "POST",
        path: "/rules/{id}",
        scope: "rules:write",
        tier: "mutating",
        parameters: [
            {
                name: "id",
                location: "path",
                required: true,
                schema: {
                    type: "string",
                },
            },
        ],
        bodyRequired: false,
        list: false,
    },
    patch_rule: {
        method: "PATCH",
        path: "/rules/{id}",
        scope: "rules:write",
        tier: "mutating",
        parameters: [
            {
                name: "id",
                location: "path",
                required: true,
                schema: {
                    type: "string",
                },
            },
        ],
        bodyRequired: false,
        list: false,
    },
    delete_rule: {
        method: "DELETE",
        path: "/rules/{id}",
        scope: "rules:write",
        tier: "mutating",
        parameters: [
            {
                name: "id",
                location: "path",
                required: true,
                schema: {
                    type: "string",
                },
            },
        ],
        bodyRequired: false,
        list: false,
    },
    attach_sync_ruleset: {
        method: "POST",
        path: "/syncs/{id}/rulesets",
        scope: "syncs:write",
        tier: "mutating",
        parameters: [
            {
                name: "id",
                location: "path",
                required: true,
                schema: {
                    type: "string",
                },
            },
        ],
        bodyRequired: true,
        list: false,
    },
} as const;
