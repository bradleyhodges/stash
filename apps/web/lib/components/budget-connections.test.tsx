import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { useIncomeCommand } from "../income/client";
import { useTransactionCommand } from "../transactions/client";
import { useBudgetPlanCommand } from "../wealth/budget-plan";
import { useWealthCommand } from "../wealth/client";

vi.mock("@/app/context/csrf-provider", () => ({
    useCsrf: () => ({ csrfToken: "fixture-csrf" }),
}));
beforeAll(() => Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true }));
afterEach(() => vi.unstubAllGlobals());

const actions = [
    "employment",
    "loan",
    "recurring",
    "goal",
    "allocation",
    "nickname",
] as const;

/** Expose the selected action once its command hooks have committed. */
const CommandProbe = ({
    action,
    onReady,
}: {
    action: (typeof actions)[number];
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
});
