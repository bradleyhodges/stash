import { webcrypto } from "node:crypto";
import {
    createCredentialRecipient,
    credentialEnvelope,
} from "@repo/shared/recovery-key-transport.ts";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useIncomeCommand } from "../income/client";
import { useTransactionCommand } from "../transactions/client";
import { useBudgetPlanCommand } from "../wealth/budget-plan";
import { useWealthCommand } from "../wealth/client";

vi.mock("@/app/context/csrf-provider", () => ({
    useCsrf: () => ({ csrfToken: "fixture-csrf" }),
}));

beforeEach(() => vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true));

afterEach(() => vi.unstubAllGlobals());

const actions = [
    "employment",
    "loan",
    "recurring",
    "goal",
    "allocation",
    "nickname",
] as const;
const stripeKey = "synthetic-restricted-key-for-browser-transport";

/** Expose the selected action once its command hooks have committed. */
const CommandProbe = ({
    action,
    onReady,
}: {
    action: (typeof actions)[number] | "stripe";
    onReady: (run: () => Promise<unknown>) => void;
}) => {
    const income = useIncomeCommand();
    const wealth = useWealthCommand();
    const allocation = useBudgetPlanCommand();
    const transactions = useTransactionCommand();

    useEffect(() => {
        const record = { id: "fixture", requestId: "fixture" };
        const commands = {
            nickname: () =>
                wealth({
                    action: "account.nickname",
                    ...record,
                    nickname: "Credit Card",
                }),
            allocation: () =>
                allocation({ action: "allocation.archive", ...record }),
            goal: () => wealth({ action: "goal.archive", ...record }),
            employment: () =>
                income({ action: "employment.archive", ...record }),
            loan: () => wealth({ action: "liability.archive", ...record }),
            recurring: () =>
                transactions({ action: "recurring.accept", key: "fixture" }),
            stripe: () => income({ action: "connect", key: stripeKey }),
        };
        onReady(commands[action]);
    }, [action, allocation, income, onReady, transactions, wealth]);

    return null;
};

describe("connected financial cache", () => {
    it.each(actions)(
        "refreshes the shared plan after %s changes",
        async (action) => {
            const cache = new QueryClient({
                defaultOptions: { queries: { retry: false } },
            });
            const keys = [
                ["budget-plan", "2026-10-09"],
                ["wealth", 1],
                ["income", "config", 1],
                ["transactions"],
                ["recurring"],
                ["bill-matching"],
            ];
            for (const key of keys) cache.setQueryData(key, { fixture: true });
            cache.setQueryData(["payees"], { fixture: true });
            vi.stubGlobal(
                "fetch",
                vi
                    .fn()
                    .mockResolvedValue(
                        new Response(
                            JSON.stringify({ success: true, id: "fixture" }),
                        ),
                    ),
            );
            let run: (() => Promise<unknown>) | undefined;
            const element = document.createElement("div");
            const root = createRoot(element);
            try {
                await act(async () =>
                    root.render(
                        <QueryClientProvider client={cache}>
                            <CommandProbe
                                action={action}
                                onReady={(command) => {
                                    run = command;
                                }}
                            />
                        </QueryClientProvider>,
                    ),
                );
                await act(async () => {
                    await run?.();
                });
                expect(cache.getQueryState(keys[0])?.isInvalidated).toBe(true);
                if (action === "nickname")
                    for (const key of keys)
                        expect(cache.getQueryState(key)?.isInvalidated).toBe(
                            true,
                        );
                if (action !== "allocation")
                    expect(
                        cache.getQueryState(
                            action === "employment" ? keys[2] : keys[1],
                        )?.isInvalidated,
                    ).toBe(true);
                if (action === "recurring")
                    for (const key of [["bill-matching"], ["payees"]])
                        expect(cache.getQueryState(key)?.isInvalidated).toBe(
                            true,
                        );
            } finally {
                await act(async () => root.unmount());
                cache.clear();
            }
        },
    );

    it("submits only a credential envelope for a new restricted Stripe key", async () => {
        // Use the same Web Crypto implementation for both ends of the exchange
        vi.stubGlobal("crypto", webcrypto);

        const server = await createCredentialRecipient(
            "stripe-connect",
            "f5c6c727-b9f3-4abf-8860-f0c608bd793b",
        );
        const fetcher = vi
            .fn<(url: string, options: RequestInit) => Promise<Response>>()
            .mockResolvedValueOnce(Response.json(server.recipient))
            .mockResolvedValueOnce(Response.json({ success: true }));
        vi.stubGlobal("fetch", fetcher);
        const cache = new QueryClient();
        let run: (() => Promise<unknown>) | undefined;
        const root = createRoot(document.createElement("div"));
        try {
            await act(async () =>
                root.render(
                    <QueryClientProvider client={cache}>
                        <CommandProbe
                            action="stripe"
                            onReady={(command) => {
                                run = command;
                            }}
                        />
                    </QueryClientProvider>,
                ),
            );
            await act(async () => {
                await run?.();
            });
            expect(fetcher).toHaveBeenCalledTimes(2);
            expect(fetcher.mock.calls.map(([path]) => path)).toEqual([
                "/api/income/stripe",
                "/api/income/stripe",
            ]);
            expect(JSON.parse(String(fetcher.mock.calls[0]?.[1].body))).toEqual(
                {
                    action: "prepare-connect",
                },
            );

            const submitted = String(fetcher.mock.calls[1]?.[1].body);
            expect(submitted).not.toContain(stripeKey);
            const command = JSON.parse(submitted);
            expect(Object.keys(command).sort()).toEqual([
                "action",
                "sealedKey",
            ]);
            expect(command.action).toBe("connect");
            await expect(
                server.open(credentialEnvelope.parse(command.sealedKey)),
            ).resolves.toEqual({ key: stripeKey });
        } finally {
            await act(async () => root.unmount());
            cache.clear();
        }
    });
});
