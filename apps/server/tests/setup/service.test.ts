import assert from "node:assert/strict";
import { test } from "node:test";

import { setupInputSchema } from "@repo/setup/schema";

import { SetupError } from "../../src/setup/errors.js";
import { validateSetupRedbark } from "../../src/setup/redbark.js";
import { createSetupService } from "../../src/setup/service.js";
import { redbarkAccount, setupInput } from "./fixtures.js";

test("setup schema preserves passwords and rejects missing email, weak passwords and unrequested fields", () => {
    assert.equal(
        setupInputSchema.parse(setupInput).password,
        setupInput.password,
    );
    for (const changes of [
        { email: undefined },
        { password: "short" },
        { role: "admin" },
        { acceptFinancialAdvice: false },
        { servicesMode: "stash-pro" },
    ]) {
        assert.equal(
            setupInputSchema.safeParse({ ...setupInput, ...changes }).success,
            false,
        );
    }
});

test("Redbark validation normalizes once and checks required scopes and API entitlement", async () => {
    const signal = new AbortController().signal;
    let account = structuredClone(redbarkAccount);
    const fetcher: typeof fetch = async (_url, init) => {
        assert.equal(
            new Headers(init?.headers).get("authorization"),
            `Bearer rbk_live_${"k".repeat(64)}`,
        );

        return Response.json(account);
    };
    assert.equal(
        await validateSetupRedbark("k".repeat(64), signal, fetcher),
        `rbk_live_${"k".repeat(64)}`,
    );
    await validateSetupRedbark(`rbk_live_${"k".repeat(64)}`, signal, fetcher);
    account.key.scopes = account.key.scopes.filter(
        (scope) => scope !== "events:read",
    );
    await assert.rejects(
        validateSetupRedbark("k".repeat(64), signal, fetcher),
        (error: unknown) =>
            error instanceof SetupError && error.code === "redbark_scopes",
    );
    account = structuredClone(redbarkAccount);
    account.entitlements.api_access = false;
    await assert.rejects(
        validateSetupRedbark("k".repeat(64), signal, fetcher),
        (error: unknown) =>
            error instanceof SetupError && error.code === "redbark_plan",
    );
    await assert.rejects(
        validateSetupRedbark("k".repeat(64), signal, async () => {
            throw new Error("private-provider-details");
        }),
        (error: unknown) =>
            error instanceof SetupError && !error.message.includes("private"),
    );
});

test("malformed Redbark account responses cannot turn truthy strings into permissions", async () => {
    for (const malformed of [
        {
            ...redbarkAccount,
            entitlements: { api_access: "false" },
            livemode: "false",
            key: { scopes: redbarkAccount.key.scopes.join(" ") },
        },
        {
            ...redbarkAccount,
            key: { scopes: redbarkAccount.key.scopes.join(" ") },
        },
        { ...redbarkAccount, entitlements: { api_access: 1 } },
        { ...redbarkAccount, object: "different-object" },
    ])
        await assert.rejects(
            validateSetupRedbark(
                "k".repeat(64),
                new AbortController().signal,
                async () => Response.json(malformed),
            ),
            (error: unknown) =>
                error instanceof SetupError && error.code === "unavailable",
        );
});

test("Redbark setup distinguishes a rejected TLS handshake from a bad API key", async () => {
    const signal = new AbortController().signal;
    const cause = Object.assign(new Error("private TLS diagnostic"), {
        code: "ERR_SSL_SSL/TLS_ALERT_HANDSHAKE_FAILURE",
    });
    await assert.rejects(
        validateSetupRedbark("k".repeat(64), signal, async () => {
            throw new TypeError("fetch failed", { cause });
        }),
        (error: unknown) =>
            error instanceof SetupError &&
            error.code === "redbark_tls_failed" &&
            error.status === 503 &&
            !error.message.includes("private"),
    );
});

test("first-run service serializes setup and reports committed accounts when Pro activation fails", async () => {
    let complete = false,
        release = () => {};
    const blocked = new Promise<void>((resolve) => {
        release = resolve;
    });
    const events: string[] = [];
    const service = createSetupService({
        available: async () => !complete,
        redbarkKey: async (input) => input.redbarkApiKey,
        validateRedbark: async () => {
            events.push("validate");
            await blocked;

            return "normalized-key";
        },
        provision: async (raw) => {
            assert.equal(
                (raw as typeof setupInput).redbarkApiKey,
                "normalized-key",
            );
            events.push("commit");
            complete = true;
        },
        pro: {
            activate: async () => {
                events.push("activate");
                throw new Error("private-provider-details");
            },
        },
    });
    const task = service.provision(
        {
            ...setupInput,
            servicesMode: "stash-pro",
            stashProProductKey: "AAAAA-BBBBB-CCCCC-DDDDD-EEEEE",
        },
        new AbortController().signal,
    );
    await assert.rejects(
        service.provision(setupInput, new AbortController().signal),
        (error: unknown) =>
            error instanceof SetupError && error.code === "busy",
    );
    release();
    assert.deepEqual(await task, { created: true, pro: "needs_attention" });
    assert.deepEqual(events, ["validate", "commit", "activate"]);
    await assert.rejects(
        service.provision(setupInput, new AbortController().signal),
        (error: unknown) =>
            error instanceof SetupError && error.code === "configured",
    );
});
