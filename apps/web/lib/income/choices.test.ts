import { beforeEach, expect, it, vi } from "vitest";

import type { IncomeState } from "./types";

const mocks = vi.hoisted(() => ({ infinite: vi.fn() }));
vi.mock("@tanstack/react-query", () => ({
    useInfiniteQuery: mocks.infinite,
    useQuery: vi.fn(),
    useQueryClient: vi.fn(),
}));
vi.mock("@/app/context/csrf-provider", () => ({ useCsrf: vi.fn() }));

import { useIncomeChoices } from "./client";

function state(): IncomeState {
    const emptyPage = { page: 1, limit: 100, total: 0, hasMore: false };

    return {
        employments: [],
        employers: [],
        rentals: [],
        accounts: [],
        properties: [],
        rules: [],
        stripeConnections: [],
        references: {
            employments: [],
            employers: [],
            rentals: [],
            accounts: [],
            properties: [],
            stripeConnections: [],
        },
        preferences: {
            startOfWeek: 0,
            stripeAvailable: true,
            stripeEnabled: false,
            stripeHasKey: false,
        },
        pagination: {
            employments: emptyPage,
            employers: emptyPage,
            rentals: emptyPage,
            accounts: emptyPage,
            properties: emptyPage,
            rules: emptyPage,
            stripeConnections: emptyPage,
        },
    };
}

beforeEach(() => {
    mocks.infinite.mockReset();
    mocks.infinite.mockReturnValue({
        data: undefined,
        hasNextPage: false,
        isFetching: false,
        error: null,
        fetchNextPage: vi.fn(),
    });
});

it("keeps incomplete detail seeds separate from full configuration choices", () => {
    const initial = state();
    useIncomeChoices(initial, "employment");
    useIncomeChoices(initial, "rental");
    useIncomeChoices(initial);
    expect(
        mocks.infinite.mock.calls.map(([options]) => options.queryKey),
    ).toEqual([
        ["income", "choices", "employment", 100],
        ["income", "choices", "rental", 100],
        ["income", "choices", "all", 100],
    ]);
});

it("follows only the form's choice pagination and keeps selected references", () => {
    const initial = state();
    initial.references.accounts = [
        {
            id: "archived",
            connectionId: "connection",
            name: "Selected account",
            currency: "AUD",
        },
    ];
    const result = useIncomeChoices(initial, "employment");
    const options = mocks.infinite.mock.calls[0][0];
    expect(result.state.accounts[0]?.name).toBe("Selected account");
    const next = state();
    next.pagination.employments = {
        page: 2,
        limit: 100,
        total: 500,
        hasMore: true,
    };
    next.pagination.accounts = {
        page: 2,
        limit: 100,
        total: 101,
        hasMore: false,
    };
    expect(options.getNextPageParam(next)).toBeUndefined();
    next.pagination.accounts = {
        page: 2,
        limit: 100,
        total: 250,
        hasMore: true,
    };
    expect(options.getNextPageParam(next)).toBe(3);
});

it("allows more rental properties after account choices are exhausted", () => {
    useIncomeChoices(state(), "rental");
    const options = mocks.infinite.mock.calls[0][0];
    const next = state();
    next.pagination.accounts = {
        page: 2,
        limit: 100,
        total: 1,
        hasMore: false,
    };
    next.pagination.properties = {
        page: 2,
        limit: 100,
        total: 300,
        hasMore: true,
    };
    expect(options.getNextPageParam(next)).toBe(3);
});
