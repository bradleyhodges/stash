import type { InstanceConfigKey } from "@repo/database/instance-config/schema";
import BrandfetchIconColour from "@repo/design-system/branding/brandfetch/icon@colour.svg";
import BrandfetchIconWhite from "@repo/design-system/branding/brandfetch/icon@white.svg";
import BrandfetchLogo from "@repo/design-system/branding/brandfetch/logo@white.svg";
import CoinmarketcapIconColour from "@repo/design-system/branding/coinmarketcap/icon@colour.svg";
import CoinmarketcapIconWhite from "@repo/design-system/branding/coinmarketcap/icon@white.svg";
import CoinmarketcapLogo from "@repo/design-system/branding/coinmarketcap/logo@white.svg";
import GoldapiIconColour from "@repo/design-system/branding/goldapi/icon@colour.svg";
import GoldapiIconWhite from "@repo/design-system/branding/goldapi/icon@white.svg";
import GoldapiLogo from "@repo/design-system/branding/goldapi/logo@white.svg";
import OpenaiIconWhite from "@repo/design-system/branding/openai/icon@white.svg";
import OpenaiIconColour from "@repo/design-system/branding/openai/icon.svg";
import OpenaiLogo from "@repo/design-system/branding/openai/logo@white.svg";
import RedbarkIconColour from "@repo/design-system/branding/redbark/icon@colour.svg";
import RedbarkIconWhite from "@repo/design-system/branding/redbark/icon@white.svg";
import RedbarkLogo from "@repo/design-system/branding/redbark/logo@white.svg";
import StripeIconColour from "@repo/design-system/branding/stripe/icon@colour.svg";
import StripeIconWhite from "@repo/design-system/branding/stripe/icon@white.svg";
import StripeLogo from "@repo/design-system/branding/stripe/integration-logo@white.svg";
import type { ImageProps } from "next/image";

import { configSections } from "./config-sections";

export interface IntegrationDefinition {
    id: string;
    name: string;
    icon: {
        // biome-ignore lint/suspicious/noExplicitAny: Use any to avoid conflicts with @svgr/webpack plugin or babel-plugin-inline-react-svg plugin.
        light: ImageProps["src"] | any;
        // biome-ignore lint/suspicious/noExplicitAny: Use any to avoid conflicts with @svgr/webpack plugin or babel-plugin-inline-react-svg plugin.
        dark: ImageProps["src"] | any;
    };
    // biome-ignore lint/suspicious/noExplicitAny: Use any to avoid conflicts with @svgr/webpack plugin or babel-plugin-inline-react-svg plugin.
    logo: ImageProps["src"] | any;
    brandColour: string;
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
        icon: {
            light: RedbarkIconColour.src,
            dark: RedbarkIconWhite.src,
        },
        logo: RedbarkLogo.src,
        brandColour: "#ff7f7f",
        initials: "R",
        description:
            "Connect bank accounts and bring your banking activity into Stash.",
        enabledKey: "is_redbark_api_enabled",
        fieldKeys: ["redbark_api_key"],
        required: true,
        help: "Redbark is required for this installation and stays enabled. Stash uses Redbark to connect to your bank accounts and bring your banking activity into Stash.",
    },
    {
        id: "coinmarketcap",
        name: "CoinMarketCap",
        icon: {
            light: CoinmarketcapIconColour.src,
            dark: CoinmarketcapIconWhite.src,
        },
        logo: CoinmarketcapLogo.src,
        brandColour: "#4068fb",
        initials: "C",
        description:
            "Store a CoinMarketCap key. Automatic imports are not currently available.",
        enabledKey: "is_coinmarketcap_api_enabled",
        fieldKeys: ["coinmarketcap_api_key"],
        help: "CoinMarketCap is used to monitor cryptocurrency prices, which are used to calculate the value of your crypto holdings.",
    },
    {
        id: "brandfetch",
        name: "Brandfetch",
        icon: {
            light: BrandfetchIconColour.src,
            dark: BrandfetchIconWhite.src,
        },
        logo: BrandfetchLogo.src,
        brandColour: "#7264f1",
        initials: "B",
        description:
            "Add brand information and logos to merchants and connected accounts.",
        enabledKey: "is_brandfetch_api_enabled",
        fieldKeys: ["brandfetch_client_id", "brandfetch_api_key"],
        help: "Brandfetch is used to add brand information and logos to merchants and connected accounts.",
    },
    {
        id: "goldapi",
        name: "GoldAPI",
        icon: {
            light: GoldapiIconColour.src,
            dark: GoldapiIconWhite.src,
        },
        logo: GoldapiLogo.src,
        brandColour: "#916c00",
        initials: "G",
        description:
            "Keep precious metal values up to date with market quotes.",
        enabledKey: "is_goldapi_api_enabled",
        fieldKeys: ["goldapi_api_key"],
        help: "GoldAPI is used to track the value of precious metals and monitor the value of your metals holdings.",
    },
    {
        id: "openai",
        name: "OpenAI",
        icon: {
            light: OpenaiIconColour.src,
            dark: OpenaiIconWhite.src,
        },
        logo: OpenaiLogo.src,
        brandColour: "#000000",
        initials: "O",
        description: "Identify merchants and enrich transaction details.",
        enabledKey: "is_openai_api_enabled",
        fieldKeys: ["openai_api_key"],
        help: "ChatGPT models can be used to identify merchants and enrich transaction details, making it easier to recognise and categorise your transactions.",
    },
    {
        id: "stripe",
        name: "Stripe",
        icon: {
            light: StripeIconColour.src,
            dark: StripeIconWhite.src,
        },
        logo: StripeLogo.src,
        brandColour: "#5539fd",
        initials: "S",
        description:
            "Sync income from personal Stripe accounts connected in Income.",
        enabledKey: "is_stripe_api_enabled",
        fieldKeys: [],
        help: "Stripe is used to sync income from personal Stripe accounts connected in Income. Each person manages their Stripe accounts and keys in Income. Turning this integration off keeps those connections saved.",
    },
];

/** Select the integration's credentials in their configured form order. */
export const integrationFields = (integration: IntegrationDefinition) => {
    const keys = new Set(integration.fieldKeys);
    return configSections.integrations.flatMap((section) =>
        section.fields.filter((field) => keys.has(field.key)),
    );
};
