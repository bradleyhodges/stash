import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { AccountsGlance } from "../../app/components/wealth/overview/accounts-glance";
import { OverviewActions } from "../../app/components/wealth/overview/actions";
import { OverviewProvider } from "../../app/components/wealth/overview/overview-provider";
import { OverviewSummary } from "../../app/components/wealth/overview/summary";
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
                <OverviewSummary summary={summary} />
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

it("retains a snapshot request id after a failed save and refreshes wealth and insights together", async () => {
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
    await act(async () => button("Record snapshot").click());
    mocks.save.mockRejectedValueOnce(new Error("Please retry"));
    await act(async () => button("Save").click());
    const first = mocks.save.mock.calls[0]?.[0];
    expect(first).toMatchObject({
        action: "snapshot.create",
        requestId: expect.any(String),
        date: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
    });
    expect(document.querySelector('[role="alert"]')?.textContent).toContain(
        "Please retry",
    );
    await act(async () => button("Save").click());
    expect(mocks.save).toHaveBeenLastCalledWith(first);
});
