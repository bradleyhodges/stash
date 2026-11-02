import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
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

describe("connected financial cache", () => {
    it.each([
        "employment",
        "loan",
        "recurring",
        "goal",
        "allocation",
        "nickname",
    ] as const)(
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
            function Probe() {
                const income = useIncomeCommand(),
                    wealth = useWealthCommand(),
                    allocation = useBudgetPlanCommand(),
                    transactions = useTransactionCommand();
                run = () =>
                    action === "nickname"
                        ? wealth({
                              action: "account.nickname",
                              id: "fixture",
                              nickname: "Credit Card",
                              requestId: "fixture",
                          })
                        : action === "allocation"
                          ? allocation({
                                action: "allocation.archive",
                                id: "fixture",
                                requestId: "fixture",
                            })
                          : action === "goal"
                            ? wealth({
                                  action: "goal.archive",
                                  id: "fixture",
                                  requestId: "fixture",
                              })
                            : action === "employment"
                              ? income({
                                    action: "employment.archive",
                                    id: "fixture",
                                    requestId: "fixture",
                                })
                              : action === "loan"
                                ? wealth({
                                      action: "liability.archive",
                                      id: "fixture",
                                      requestId: "fixture",
                                  })
                                : transactions({
                                      action: "recurring.accept",
                                      key: "fixture",
                                  });

                return null;
            }
            const element = document.createElement("div");
            const root = createRoot(element);
            try {
                await act(async () =>
                    root.render(
                        <QueryClientProvider client={cache}>
                            <Probe />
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
