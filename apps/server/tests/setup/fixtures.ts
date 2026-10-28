import type { SetupInput } from "@repo/setup/schema";

export const setupInput: SetupInput = {
    name: "Setup administrator",
    username: "setup-admin",
    email: "setup@example.invalid",
    password: "  spaces remain part of this password  ",
    acceptFinancialAdvice: true,
    currency: "AUD",
    timezone: "Australia/Perth",
    yearOfBirth: 1990,
    holidaysCountry: "AU",
    holidaysState: "WA",
    redbarkApiKey: "k".repeat(64),
    servicesMode: "manual",
    manualServices: {
        coinmarketcapApiKey: "",
        goldapiApiKey: "",
        openaiApiKey: "",
    },
    stashProProductKey: "",
};

export const redbarkAccount = {
    id: "account-setup-test",
    object: "account",
    plan: "developer",
    status: "active",
    entitlements: { api_access: true, brokerage: false },
    livemode: true,
    key: {
        id: "key-setup-test",
        name: "Setup",
        legacy: false,
        scopes: [
            "account:read",
            "connections:read",
            "connections:write",
            "data:read",
            "categories:read",
            "events:read",
            "categories:write",
        ],
    },
    billing: { period_end: null },
};
