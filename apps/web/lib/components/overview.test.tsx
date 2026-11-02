import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";

import { AccountsGlance } from "../../app/components/wealth/overview/accounts-glance";
import { OverviewActions } from "../../app/components/wealth/overview/actions";
import { BalanceBreakdown } from "../../app/components/wealth/overview/balance-breakdown";
import { OverviewProvider } from "../../app/components/wealth/overview/overview-provider";
import { OverviewSummary } from "../../app/components/wealth/overview/summary";
import { money } from "../wealth/format";
import type { WealthSummary } from "../wealth/types";

const mocks = vi.hoisted(() => ({
    wealth: vi.fn(),
    save: vi.fn(),
    refetch: vi.fn(),
}));
vi.mock("@/lib/wealth/client", () => ({
    useWealth: mocks.wealth,
    useWealthCommand: () => mocks.save,
}));
vi.mock("@/env", () => ({ env: {} }));
vi.mock("@repo/design-system/fonts", () => ({
    font: { inter: { className: "font-inter" } },
}));

const summary: WealthSummary = {
    assets: 100,
    super: 50,
    liabilities: 20,
    netWorth: 130,
    investable: 100,
    excludedCurrencies: ["USD"],
    incomplete: true,
    missingBalances: 1,
};
let root: Root, container: HTMLDivElement, cache: QueryClient;
beforeAll(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    vi.stubGlobal(
        "ResizeObserver",
        class {
            observe() {}
            unobserve() {}
            disconnect() {}
        },
    );
    Object.defineProperty(window, "matchMedia", {
        configurable: true,
        value: (query: string) => ({
            matches: false,
            media: query,
            addEventListener() {},
            removeEventListener() {},
        }),
    });
});
beforeEach(() => {
    mocks.save.mockReset().mockResolvedValue(undefined);
    mocks.refetch.mockReset().mockResolvedValue(undefined);
    mocks.wealth.mockReset().mockReturnValue({
        data: { summary },
        refetch: mocks.refetch,
        isFetching: false,
    });
    cache = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
});
afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    cache.clear();
});
function button(label: string) {
    const result = [...document.querySelectorAll("button")].find(
        (node) => node.textContent?.trim() === label,
    );
    if (!result) throw new Error(`Missing ${label}`);

    return result;
}

it("keeps unavailable balances distinct from zero and labels incomplete AUD totals", async () => {
    await act(async () =>
        root.render(
            <>
                <OverviewSummary summary={summary} currency="AUD" />
                <AccountsGlance
                    title={<h2>Accounts at a glance</h2>}
                    actions={null}
                    total={1}
                    accounts={[
                        {
                            id: "unknown",
                            name: "Unknown balance",
                            currency: "AUD",
                            type: "savings",
                            number: null,
                            balance: null,
                            institution: null,
                            freshness: null,
                            observedAt: null,
                        },
                    ]}
                />
            </>,
        ),
    );
    expect(container.textContent).toContain("Known net worth");
    expect(container.textContent).toContain(
        "Balances in USD are excluded from AUD totals",
    );
    expect(container.querySelector("tbody")?.textContent).toContain(
        "Not available",
    );
    expect(container.querySelector("tbody")?.textContent).not.toContain(
        "$0.00",
    );
});

it.each(["AUD", "NZD", "USD"])(
    "labels the %s net-worth summary and balance breakdown with the returned currency",
    async (currency) => {
        const current = { ...summary, excludedCurrencies: ["EUR"] };
        await act(async () =>
            root.render(
                <>
                    <OverviewSummary summary={current} currency={currency} />
                    <BalanceBreakdown
                        summary={current}
                        currency={currency}
                        accounts={1}
                        heading={<h2>Balances</h2>}
                    />
                </>,
            ),
        );
        expect(container.textContent).toContain(money(130, currency));
        expect(container.textContent).toContain(money(100, currency));
        expect(container.textContent).toContain(money(50, currency));
        expect(container.textContent).toContain(money(20, currency));
        expect(container.textContent).toContain(
            `Balances in EUR are excluded from ${currency} totals`,
        );
        expect(container.textContent).toContain(`Known balances · ${currency}`);
    },
);

it("refreshes wealth and insights without offering manual snapshot capture", async () => {
    const invalidate = vi.spyOn(cache, "invalidateQueries");
    await act(async () =>
        root.render(
            <QueryClientProvider client={cache}>
                <OverviewProvider>
                    <OverviewActions />
                </OverviewProvider>
            </QueryClientProvider>,
        ),
    );
    expect(mocks.wealth).toHaveBeenCalledOnce();
    await act(async () => button("Refresh").click());
    expect(mocks.refetch).toHaveBeenCalledOnce();
    expect(invalidate).toHaveBeenCalledWith({
        queryKey: ["transactions", "insights"],
    });
    expect(container.textContent).not.toContain("Record snapshot");
    expect(mocks.save).not.toHaveBeenCalled();
});
