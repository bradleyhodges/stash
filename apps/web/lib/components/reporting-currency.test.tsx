import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, type ReactElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { CurrencyField } from "@/app/components/wealth/forms/currency-field";
import { InstanceConfigProvider } from "@/app/context/instance-config";
import { useCashFlow } from "@/lib/transactions/client";
import { useBudgetPlan } from "@/lib/wealth/budget-plan";
import { useWealth } from "@/lib/wealth/client";

vi.mock("@repo/design-system/fonts", () => ({
    font: { inter: { className: "font-inter" } },
}));

let root: Root;
let container: HTMLDivElement;
let client: QueryClient;

beforeEach(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
});

afterEach(async () => {
    await act(async () => root.unmount());
    client.clear();
    container.remove();
    vi.unstubAllGlobals();
});

/** Exercise the public provider while keeping the account's query cache mounted. */
const render = async (currency: string, children: ReactNode): Promise<void> =>
    act(async () => {
        root.render(
            <QueryClientProvider client={client}>
                <InstanceConfigProvider
                    value={{
                        currency,
                        instanceName: "Fixture",
                        brandfetchClientId: "",
                        dateFormat: "DD/MM/YYYY",
                        timeFormat: "h:mm a",
                    }}
                >
                    {children}
                </InstanceConfigProvider>
            </QueryClientProvider>,
        );
    });

/** Show only server-labelled report data so a provider update cannot relabel old amounts. */
const Reports = (): ReactElement => {
    const wealth = useWealth(1, "overview");
    const budget = useBudgetPlan();
    const flow = useCashFlow({
        from: "2026-11-01",
        to: "2026-11-02",
        search: "",
        account: "",
    });

    return (
        <output>
            {[
                wealth.data?.reportingCurrency,
                budget.data?.currency,
                flow.data?.currency,
            ]
                .map((value) => value ?? "Loading")
                .join(" ")}
        </output>
    );
};

/** Waits for React to commit the reports after the query cache updates. */
const expectReportLabels = async (labels: string): Promise<void> => {
    await vi.waitFor(async () => {
        await act(async () => {});
        expect(container.textContent).toBe(labels);
    });
};

it("keeps wealth, budget and cash-flow caches separate when currency changes", async () => {
    let currency = "AUD";
    let pending = false;
    const complete: (() => void)[] = [];
    const request = vi.fn(() => {
        const body = { currency, reportingCurrency: currency };
        return new Promise<Response>((resolve) => {
            const finish = () => resolve(new Response(JSON.stringify(body)));
            if (pending) complete.push(finish);
            else finish();
        });
    });
    vi.stubGlobal("fetch", request);

    await render("AUD", <Reports />);
    await expectReportLabels("AUD AUD AUD");

    currency = "NZD";
    pending = true;
    await render("NZD", <Reports />);
    expect(container.textContent).toBe("Loading Loading Loading");
    expect(complete).toHaveLength(3);

    await act(async () => {
        for (const finish of complete) finish();
    });
    await expectReportLabels("NZD NZD NZD");

    await render("AUD", <Reports />);
    expect(container.textContent).toBe("AUD AUD AUD");
    expect(request).toHaveBeenCalledTimes(6);
});

it.each(["AUD", "NZD", "USD"])(
    "uses %s for new records while retaining explicit record currencies",
    async (currency) => {
        await render(
            currency,
            <>
                <form data-new>
                    <CurrencyField />
                </form>
                <form data-existing>
                    <CurrencyField value="GBP" />
                </form>
            </>,
        );
        expect(
            container.querySelector<HTMLInputElement>("form[data-new] input")
                ?.value,
        ).toBe(currency);
        expect(
            container.querySelector<HTMLInputElement>(
                "form[data-existing] input",
            )?.value,
        ).toBe("GBP");
    },
);

it("keeps an open form's currency when settings change and uses the new default on the next form", async () => {
    await render(
        "NZD",
        <form key="first">
            <CurrencyField />
        </form>,
    );
    await render(
        "USD",
        <form key="first">
            <CurrencyField />
        </form>,
    );
    expect(container.querySelector<HTMLInputElement>("input")?.value).toBe(
        "NZD",
    );
    await render(
        "USD",
        <form key="next">
            <CurrencyField />
        </form>,
    );
    expect(container.querySelector<HTMLInputElement>("input")?.value).toBe(
        "USD",
    );
});
