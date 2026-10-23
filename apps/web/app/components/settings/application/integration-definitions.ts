import type { InstanceConfigKey } from "@repo/database/instance-config/schema";
import { configSections } from "./config-sections";

export interface IntegrationDefinition {
    id: string;
    name: string;
    initials: string;
    description: string;
    enabledKey: Extract<InstanceConfigKey, `is_${string}_api_enabled`>;
    fieldKeys: readonly InstanceConfigKey[];
    required?: boolean;
    help?: string;
}

export const integrations: readonly IntegrationDefinition[] = [
    {
        id: "redbark",
        name: "Redbark",
        initials: "R",
        description:
            "Connect bank accounts and bring your banking activity into Stash.",
        enabledKey: "is_redbark_api_enabled",
        fieldKeys: ["redbark_api_key"],
        required: true,
        help: "Redbark is required for this installation and stays enabled.",
    },
    {
        id: "stash",
        name: "Stash API",
        initials: "S",
        description:
            "Store an API key for this installation. No automatic import is currently connected.",
        enabledKey: "is_stash_api_enabled",
        fieldKeys: ["stash_api_key"],
    },
    {
        id: "coinmarketcap",
        name: "CoinMarketCap",
        initials: "C",
        description:
            "Store a CoinMarketCap key. Automatic imports are not currently available.",
        enabledKey: "is_coinmarketcap_api_enabled",
        fieldKeys: ["coinmarketcap_api_key"],
    },
    {
        id: "brandfetch",
        name: "Brandfetch",
        initials: "B",
        description:
            "Add brand information and logos to merchants and connected accounts.",
        enabledKey: "is_brandfetch_api_enabled",
        fieldKeys: ["brandfetch_client_id", "brandfetch_api_key"],
    },
    {
        id: "goldapi",
        name: "GoldAPI",
        initials: "G",
        description:
            "Keep precious metal values up to date with market quotes.",
        enabledKey: "is_goldapi_api_enabled",
        fieldKeys: ["goldapi_api_key"],
    },
    {
        id: "openai",
        name: "OpenAI",
        initials: "O",
        description: "Identify merchants and enrich transaction details.",
        enabledKey: "is_openai_api_enabled",
        fieldKeys: ["openai_api_key"],
    },
    {
        id: "stripe",
        name: "Stripe",
        initials: "S",
        description:
            "Sync income from personal Stripe accounts connected in Income.",
        enabledKey: "is_stripe_api_enabled",
        fieldKeys: [],
        help: "Each person manages their Stripe accounts and keys in Income. Turning this integration off keeps those connections saved.",
    },
];

export function integrationFields(integration: IntegrationDefinition) {
    return configSections.integrations.flatMap((section) =>
        section.fields.filter((field) =>
            integration.fieldKeys.includes(field.key),
        ),
    );
}
