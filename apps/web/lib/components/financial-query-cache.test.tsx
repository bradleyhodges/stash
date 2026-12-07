import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { useIncomeChoices } from "../income/client";
import type { IncomePage, IncomeState } from "../income/types";
import { useWealth, useWealthCommand } from "../wealth/client";

vi.mock("@/app/context/csrf-provider", () => ({
    useCsrf: () => ({ csrfToken: "test-csrf" }),
}));

let client: QueryClient;
let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    client = new QueryClient();
    container = document.createElement("div");
    root = createRoot(container);
});

afterEach(async () => {
    await act(async () => root.unmount());
    client.clear();
    vi.unstubAllGlobals();
});

/** Show the account name delivered to one mounted scope and page. */
const AccountName = ({
    page,
    scope,
}: {
    page: number;
    scope: "all" | "overview";
}): ReactElement => {
    const { data } = useWealth(page, scope);

    return <output>{data?.accounts[0]?.name}</output>;
};

/** Submit the real account nickname command from within the query provider. */
const RenameAccount = (): ReactElement => {
    const save = useWealthCommand();

    return (
        <button
            type="button"
            onClick={() =>
                void save({
                    action: "account.nickname",
                    id: "account_01M4QMYT73B7FANB0FQAXJ26CM",
                    nickname: "Rainy day",
                    requestId: "66b60f01-2c29-481b-826f-92b91f701b30",
                })
            }
        >
            Rename account
        </button>
    );
};

it("refreshes mounted wealth pages in different scopes after saving a nickname", async () => {
    // Persist the nickname at the HTTP boundary so both active readers must fetch it again
    let name = "Savings";
    vi.stubGlobal("fetch", async (resource: string, init?: RequestInit) => {
        const url = new URL(resource, "https://stash.test");
        if (url.pathname !== "/api/wealth")
            throw new Error("Unexpected request path");

        if (init?.method === "POST") {
            const command: unknown = JSON.parse(String(init.body));
            if (
                !command ||
                typeof command !== "object" ||
                !("nickname" in command) ||
                typeof command.nickname !== "string"
            )
                return new Response(null, { status: 400 });

            name = command.nickname;

            return Response.json({ success: true });
        }

        return Response.json({ accounts: [{ name }] });
    });
    await act(async () =>
        root.render(
            <QueryClientProvider client={client}>
                <AccountName page={1} scope="all" />

                <AccountName page={2} scope="overview" />

                <RenameAccount />
            </QueryClientProvider>,
        ),
    );
    const names = () =>
        Array.from(container.querySelectorAll("output"), (item) => item.value);
    await vi.waitFor(() => expect(names()).toEqual(["Savings", "Savings"]));

    await act(async () => container.querySelector("button")?.click());

    await vi.waitFor(() => expect(names()).toEqual(["Rainy day", "Rainy day"]));
});

/** Start with an income detail response that omits unrelated choices. */
const emptyIncome = (page: number): IncomeState => {
    const missing: IncomePage = { page, limit: 1, total: 0, hasMore: false };

    return {
        employments: [],
        employers: [],
        rentals: [],
        rules: [],
        accounts: [],
        properties: [],
        stripeConnections: [],
        preferences: {
            startOfWeek: 1,
            stripeAvailable: false,
            stripeEnabled: false,
            stripeHasKey: false,
        },
        references: {
            employments: [],
            employers: [],
            rentals: [],
            accounts: [],
            properties: [],
            stripeConnections: [],
        },
        pagination: {
            employments: missing,
            employers: missing,
            rentals: missing,
            rules: missing,
            accounts: missing,
            properties: missing,
            stripeConnections: missing,
        },
    };
};

/** Show property choices and expose the next-page action from the real hook. */
const PropertyChoices = ({
    seed,
    scope,
}: {
    seed: IncomeState;
    scope: "all" | "employment";
}): ReactElement => {
    const { state, hasMore, load } = useIncomeChoices(seed, scope);

    return (
        <>
            <output>
                {state.properties.map(({ name }) => name).join(", ")}
            </output>

            <button type="button" disabled={!hasMore} onClick={load}>
                Load more choices
            </button>
        </>
    );
};

it("still loads the full income choices after a narrow employment form warmed the cache", async () => {
    const detail = emptyIncome(1);
    const first = {
        ...emptyIncome(1),
        properties: [{ id: "home", name: "Hills cottage", currency: "AUD" }],
    };
    first.pagination.properties = {
        page: 1,
        limit: 1,
        total: 2,
        hasMore: true,
    };
    const second = {
        ...emptyIncome(2),
        properties: [{ id: "unit", name: "Lake unit", currency: "AUD" }],
    };
    vi.stubGlobal("fetch", async (resource: string) => {
        const url = new URL(resource, "https://stash.test");
        if (
            url.pathname !== "/api/income" ||
            url.searchParams.get("page") !== "2"
        )
            throw new Error("Expected the next income choices page");

        return Response.json(second);
    });

    // Warm the same client with exhausted employment choices before opening the broader form
    await act(async () =>
        root.render(
            <QueryClientProvider client={client}>
                <PropertyChoices seed={detail} scope="employment" />
            </QueryClientProvider>,
        ),
    );
    expect(container.querySelector("button")?.disabled).toBe(true);

    await act(async () =>
        root.render(
            <QueryClientProvider client={client}>
                <PropertyChoices seed={first} scope="all" />
            </QueryClientProvider>,
        ),
    );
    expect(container.querySelector("button")?.disabled).toBe(false);
    await act(async () => container.querySelector("button")?.click());

    await vi.waitFor(() =>
        expect(container.querySelector("output")?.value).toContain("Lake unit"),
    );
    expect(container.querySelector("output")?.value).toContain("Hills cottage");
});
