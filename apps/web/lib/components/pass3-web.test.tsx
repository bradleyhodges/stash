import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it, vi } from "vitest";

import { AccountField } from "../../app/components/income/shared/account-field";
import { useApi } from "../../app/hooks/useApi";
import type { IncomeState } from "../income/types";

const query = vi.hoisted(() => ({
    run: undefined as undefined | (() => Promise<unknown>),
}));
vi.mock("@tanstack/react-query", () => ({
    useQuery: (options: { queryFn: () => Promise<unknown> }) => {
        query.run = options.queryFn;

        return {};
    },
}));
vi.mock("@/app/context/csrf-provider", () => ({
    useCsrf: () => ({ csrfToken: "fixture" }),
}));
vi.mock("@repo/design-system/components/select", () => ({
    SelectSeparator: () => null,
}));
vi.mock("../../app/components/wealth/forms/account-select-field", () => ({
    AccountSelectField: ({ children }: { children: ReactNode }) => (
        <select>{children}</select>
    ),
}));
beforeAll(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
});
afterEach(() => {
    vi.unstubAllGlobals();
});

it("sorts income options without changing the cached parent accounts", async () => {
    const accounts: IncomeState["accounts"] = [
        {
            id: "b",
            connectionId: "c",
            name: "Savings",
            institutionName: "Z bank",
            currency: "AUD",
        },
        {
            id: "a",
            connectionId: "c",
            name: "Everyday",
            institutionName: "A bank",
            currency: "AUD",
        },
    ];
    Object.freeze(accounts);
    const state: IncomeState = {
        employments: [],
        employers: [],
        rentals: [],
        rules: [],
        accounts,
        properties: [],
        stripeConnections: [],
        preferences: {
            startOfWeek: 1,
            stripeAvailable: true,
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
        pagination: Object.fromEntries(
            [
                "employments",
                "employers",
                "rentals",
                "rules",
                "accounts",
                "properties",
                "stripeConnections",
            ].map((key) => [
                key,
                { page: 1, limit: 50, total: 0, hasMore: false },
            ]),
        ) as IncomeState["pagination"],
    };
    const container = document.createElement("div");
    const root = createRoot(container);
    try {
        await act(async () => root.render(<AccountField state={state} />));
        expect(
            [...container.querySelectorAll("option")].map(
                (option) => option.value,
            ),
        ).toEqual(["", "a", "b"]);
        expect(accounts.map((account) => account.id)).toEqual(["b", "a"]);
    } finally {
        await act(async () => root.unmount());
    }
});

it("rejects HTTP errors before treating their JSON body as successful data", async () => {
    const json = vi.fn();
    vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue({ ok: false, status: 503, json }),
    );
    useApi("fixture");
    await expect(query.run?.()).rejects.toThrow("Unable to load data");
    expect(json).not.toHaveBeenCalled();
});

it("returns successful API data unchanged", async () => {
    const data = { data: [{ id: "fixture" }] };
    vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue({ ok: true, json: async () => data }),
    );
    useApi("fixture");
    await expect(query.run?.()).resolves.toBe(data);
});
