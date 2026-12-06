import assert from "node:assert/strict";

import type { SetupInput } from "@repo/setup/schema";
import {
    credentialRecipient,
    type SetupCredentialOperation,
    sealCredentials,
} from "@repo/shared/recovery-key-transport.ts";

/** Perform the browser's recipient exchange against a real setup server. */
export const sealedSetupBody = async (
    origin: string,
    headers: Record<string, string>,
    operation: SetupCredentialOperation,
    input: unknown,
): Promise<string> => {
    const response = await fetch(
        `${origin}/_core/setup/credentials/recipient`,
        {
            method: "POST",
            headers: { ...headers, "content-type": "application/json" },
            body: JSON.stringify({ operation }),
        },
    );
    assert.equal(response.status, 200);
    const recipient = credentialRecipient.parse(await response.json());
    return JSON.stringify(
        await sealCredentials(`setup-${operation}`, recipient, input),
    );
};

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
