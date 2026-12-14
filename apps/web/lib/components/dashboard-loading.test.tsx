import { act, type ReactElement } from "react";
import { createRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { expect, it, vi } from "vitest";
import DashboardLoading from "../../app/(routes)/(authenticated)/dashboard/loading";
import {
    OverviewRecentTransactions,
    useOverviewRecentTransactions,
} from "../../app/components/wealth/overview/recent-transactions";

const query = vi.hoisted(() => vi.fn());
vi.mock("@/lib/transactions/client", () => ({ useTransactions: query }));

const RecentTransactions = (): ReactElement => (
    <OverviewRecentTransactions query={useOverviewRecentTransactions()} />
);

it("server-renders one dashboard status and keeps the sample out of the accessibility tree", () => {
    const container = document.createElement("div");
    container.innerHTML = renderToString(<DashboardLoading />);

    expect(container.querySelectorAll('[role="status"]')).toHaveLength(1);
    expect(container.querySelector("[skullet-status]")?.textContent).toBe(
        "Loading dashboard",
    );
    expect(
        container.querySelector(
            '[aria-busy="true"] [inert][aria-hidden="true"] dl',
        ),
    ).not.toBeNull();
});

it("reveals recent transactions, retains cached rows on refresh and allows retry after failure", async () => {
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    const refetch = vi.fn();

    // Give the loaded pane browser-like dimensions so Skullet's persistence check runs in jsdom
    const height = vi
        .spyOn(HTMLElement.prototype, "offsetHeight", "get")
        .mockReturnValue(100);
    localStorage.removeItem("skullet:shapes");

    /**
     * Renders the panel with a specific state of the recent transaction query.
     *
     * @param data - The previously loaded transaction response, if available.
     * @param error - A failed request, if present.
     * @param isFetching - Whether another request is in progress.
     */
    const render = async (
        data?: { transactions: unknown[] },
        error: Error | null = null,
        isFetching: boolean = false,
    ): Promise<void> => {
        query.mockReturnValue({ data, error, isFetching, refetch });

        await act(async () => root.render(<RecentTransactions />));
    };

    try {
        await render(undefined, null, true);
        expect(container.querySelector("[skullet-status]")?.textContent).toBe(
            "Loading recent transactions",
        );
        expect(
            container.querySelectorAll('[inert] [data-slot="date-cell"]'),
        ).toHaveLength(3);

        const data = {
            transactions: [
                {
                    id: "record-1",
                    connectionId: "connection",
                    accountId: "account",
                    accountName: "Everyday savings",
                    date: "2026-01-02",
                    description: "Coffee",
                    merchant: "Neighbourhood Cafe",
                    amount: -5,
                    currency: "AUD",
                    status: "posted",
                },
            ],
        };
        await render(data);
        expect(localStorage.getItem("skullet:shapes")).toBeNull();
        expect(container.querySelector('[aria-busy="true"]')).toBeNull();
        expect(
            container.querySelector('[data-slot="transaction-title"]')
                ?.textContent,
        ).toBe("Neighbourhood Cafe");

        await render(data, new Error("Offline"), true);
        expect(
            container.querySelector('[data-slot="transaction-title"]')
                ?.textContent,
        ).toBe("Neighbourhood Cafe");
        expect(
            container.querySelector('[role="alert"]')?.textContent,
        ).toContain("last loaded information");

        await render({ transactions: [] });
        expect(container.querySelector("h3")?.textContent).toBe(
            "No transactions match",
        );

        await render(undefined, new Error("Offline"));
        const alert = container.querySelector('[role="alert"]');
        expect(alert?.textContent).toContain("couldn't be loaded");
        expect(alert?.textContent).not.toContain("Offline");
        await act(async () => alert?.querySelector("button")?.click());
        expect(refetch).toHaveBeenCalledOnce();
    } finally {
        await act(async () => root.unmount());
        height.mockRestore();
        container.remove();
    }
});
