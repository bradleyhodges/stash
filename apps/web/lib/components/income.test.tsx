import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import {
    afterEach,
    beforeAll,
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from "vitest";
import { EmploymentForm } from "../../app/components/income/employment/employment-form";
import { IncomePage } from "../../app/components/income/income-page";
import { AccountField } from "../../app/components/income/shared/account-field";
import { TargetField } from "../../app/components/income/shared/target-field";
import type { Employment, IncomeReceipts, IncomeState } from "../income/types";

vi.mock("@repo/design-system/fonts", () => ({
    font: { inter: { className: "font-inter" } },
}));
const hooks = vi.hoisted(() => ({
    config: vi.fn(),
    receipts: vi.fn(),
    save: vi.fn(),
    refetch: vi.fn(),
}));
vi.mock("@/lib/income/client", () => ({
    useIncome: hooks.config,
    useIncomeReceipts: hooks.receipts,
    useIncomeCommand: () => hooks.save,
    useIncomeChoices: (state: IncomeState) => ({
        state,
        hasMore: false,
        error: null,
        pending: false,
        load: vi.fn(),
    }),
}));

function incomeState(page = 1): IncomeState {
    const pagination = { page, limit: 50, total: 60, hasMore: page === 1 };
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
            employments: pagination,
            employers: pagination,
            rentals: pagination,
            rules: pagination,
            accounts: pagination,
            properties: pagination,
            stripeConnections: pagination,
        },
    };
}
const receipts: IncomeReceipts = {
    receipts: [],
    pagination: { page: 1, limit: 50, total: 0, hasMore: false },
    totals: [
        {
            currency: "AUD",
            received: 200,
            refunds: 0,
            fees: 0,
            net: 200,
            count: 2,
            unassigned: 2,
            ambiguous: 0,
            unavailable: 1,
        },
    ],
    filter: {
        from: "2026-10-01",
        to: "2026-10-31",
        currency: null,
        provider: "bank",
        mode: "live",
    },
};
let root: Root;
let container: HTMLDivElement;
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
        value: (media: string) => ({
            matches: false,
            media,
            addEventListener() {},
            removeEventListener() {},
        }),
    });
});
beforeEach(() => {
    vi.clearAllMocks();
    window.history.replaceState(null, "", "/income");
    hooks.config.mockImplementation((page = 1) => ({
        data: incomeState(page),
        error: null,
        isFetching: false,
        refetch: hooks.refetch,
    }));
    hooks.receipts.mockReturnValue({
        data: receipts,
        error: null,
        refetch: hooks.refetch,
    });
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
});
afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
});
function button(text: string) {
    const match = [
        ...document.querySelectorAll<HTMLButtonElement>("button"),
    ].find((node) => node.textContent?.trim() === text);
    if (!match) throw new Error(`Missing button ${text}`);
    return match;
}
function select(label: string) {
    const node = [...document.querySelectorAll("label")].find(
        (node) => node.textContent === label,
    );
    const trigger = node && document.getElementById(node.htmlFor);
    if (!trigger) throw new Error(`Missing select ${label}`);
    return trigger;
}
async function choose(label: string, value: string) {
    await act(async () => select(label).click());
    const option = [
        ...document.querySelectorAll<HTMLElement>('[role="option"]'),
    ].find((node) => node.textContent === value);
    if (!option) throw new Error(`Missing option ${value}`);
    await act(async () => option.click());
}

describe("Income composition", () => {
    it("submits employer, regular pay and collapsed optional fields together with a request identity", async () => {
        const employment: Employment = {
            id: "employment_01ARZ3NDEKTSV4RRFFQ69G5FAV",
            employerId: "employer_01ARZ3NDEKTSV4RRFFQ69G5FAV",
            employerName: "Example employer",
            employer: {
                id: "employer_01ARZ3NDEKTSV4RRFFQ69G5FAV",
                legalName: "Example employer",
                abn: "12 345 678 901",
                domain: "example.test",
                shared: false,
            },
            type: "full",
            status: "employed",
            startDate: "2025-01-01",
            resignDate: null,
            endDate: null,
            annualSalary: 100000,
            netPay: 2800,
            nextPayDate: "2026-10-16",
            currency: "AUD",
            payFrequency: "2w",
            payDayOfWeek: 4,
            payDayOfMonth: null,
            secondPayDayOfMonth: null,
            annualBonusAmount: 500,
            annualBonusPercent: null,
            bonusFrequency: "annum",
            superPercent: 12,
            claimTaxFreeThreshold: true,
            linkedAccountId: "account_01ARZ3NDEKTSV4RRFFQ69G5FAV",
        };
        await act(async () =>
            root.render(
                <EmploymentForm
                    state={incomeState()}
                    employment={employment}
                />,
            ),
        );
        await act(async () => button("Edit").click());
        const form = document.querySelector("[role='dialog'] form");
        if (!form) throw new Error("Missing employment form");
        await act(async () =>
            form.dispatchEvent(
                new Event("submit", { bubbles: true, cancelable: true }),
            ),
        );
        expect(hooks.save).toHaveBeenCalledWith({
            action: "employment.update",
            id: "employment_01ARZ3NDEKTSV4RRFFQ69G5FAV",
            requestId: expect.any(String),
            employment: {
                employer: {
                    id: "employer_01ARZ3NDEKTSV4RRFFQ69G5FAV",
                    legalName: "Example employer",
                    abn: "12345678901",
                    domain: "example.test",
                },
                type: "full",
                status: "employed",
                startDate: "2025-01-01",
                resignDate: null,
                endDate: null,
                annualSalary: 100000,
                netPay: 2800,
                nextPayDate: "2026-10-16",
                currency: "AUD",
                payFrequency: "2w",
                payDayOfWeek: 4,
                payDayOfMonth: null,
                secondPayDayOfMonth: null,
                annualBonusAmount: 500,
                annualBonusPercent: null,
                bonusFrequency: "annum",
                superPercent: 12,
                claimTaxFreeThreshold: true,
                linkedAccountId: "account_01ARZ3NDEKTSV4RRFFQ69G5FAV",
            },
        });
    });
    it("keeps one configuration query and resets paging when switching tabs, polling only Stripe", async () => {
        await act(async () =>
            root.render(<IncomePage initialSection="employment" />),
        );
        expect(hooks.config).toHaveBeenCalledTimes(1);
        expect(hooks.config).toHaveBeenLastCalledWith(1, false);
        expect(container.querySelectorAll("h1")).toHaveLength(1);
        await act(async () => button("Next").click());
        expect(hooks.config).toHaveBeenLastCalledWith(2, false);
        await act(async () => button("Stripe").click());
        expect(hooks.config).toHaveBeenLastCalledWith(1, true);
        expect(container.textContent).toContain("Connect a Stripe account");
        await act(async () => button("Rental income (60)").click());
        expect(hooks.config).toHaveBeenLastCalledWith(1, false);
    });
    it("keeps the heading and tabs available during initial failure and retries", async () => {
        hooks.config.mockReturnValue({
            data: undefined,
            error: new Error("Income is unavailable"),
            isFetching: false,
            refetch: hooks.refetch,
        });
        await act(async () =>
            root.render(<IncomePage initialSection="employment" />),
        );
        expect(container.querySelector("h1")?.textContent).toBe("Income");
        expect(container.querySelectorAll('[role="tab"]')).toHaveLength(5);
        expect(container.textContent).toContain("Income is unavailable");
        await act(async () => button("Try again").click());
        expect(hooks.refetch).toHaveBeenCalledTimes(1);
    });
    it("keeps loaded records and retry visible when a refresh fails", async () => {
        hooks.config.mockReturnValue({
            data: incomeState(),
            error: new Error("Offline"),
            isFetching: false,
            refetch: hooks.refetch,
        });
        await act(async () =>
            root.render(<IncomePage initialSection="rental" />),
        );
        expect(container.textContent).toContain(
            "Showing the last loaded records",
        );
        expect(container.textContent).toContain(
            "Keep rent connected to your property",
        );
        await act(async () => button("Retry").click());
        expect(hooks.refetch).toHaveBeenCalledTimes(1);
    });
    it("loads receipt totals independently and resets Stripe mode when switching payment sources", async () => {
        await act(async () =>
            root.render(<IncomePage initialSection="receipts" />),
        );
        expect(hooks.receipts).toHaveBeenLastCalledWith(
            expect.any(String),
            expect.any(String),
            "bank",
            1,
            "live",
        );
        expect(container.textContent).toContain("Incomplete");
        expect(container.textContent).not.toContain("$200.00");
        await choose("Payment source", "Stripe");
        await choose("Stripe mode", "Test payments");
        expect(hooks.receipts).toHaveBeenLastCalledWith(
            expect.any(String),
            expect.any(String),
            "stripe",
            1,
            "test",
        );
        await choose("Payment source", "Bank feeds");
        expect(hooks.receipts).toHaveBeenLastCalledWith(
            expect.any(String),
            expect.any(String),
            "bank",
            1,
            "live",
        );
        expect(select("Payment source").textContent).toContain("Bank feeds");
    });
    it("retains selected accounts and attribution targets outside the loaded reference page", async () => {
        await act(async () =>
            root.render(
                <form>
                    <AccountField state={incomeState()} value="older-account" />
                    <TargetField
                        state={incomeState()}
                        target={{ type: "employment", id: "older-employment" }}
                        targetName="Previous employer"
                    />
                </form>,
            ),
        );
        expect(select("Receiving bank account").textContent).toContain(
            "Current linked account",
        );
        expect(select("Attribute to").textContent).toContain(
            "Previous employer",
        );
        const form = container.querySelector("form");
        if (!form) throw new Error("Missing form");
        const data = new FormData(form);
        expect(data.get("linkedAccountId")).toBe("older-account");
        expect(data.get("target")).toBe("employment:older-employment");
    });
});

vi.mock("@/env", () => ({
    env: { NEXT_PUBLIC_BRANDFETCH_CLIENT_ID: "test-client-id" },
}));
