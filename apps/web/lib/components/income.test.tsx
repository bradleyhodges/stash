import { reconcileRentalPayments } from "@repo/database/income/rental-payments";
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
import { RentalPaymentDetails } from "../../app/components/income/rental/payment-status";
import { RentalForm } from "../../app/components/income/rental/rental-form";
import { AccountField } from "../../app/components/income/shared/account-field";
import { TargetField } from "../../app/components/income/shared/target-field";
import { StripeSection } from "../../app/components/income/stripe/section";
import type {
    Employment,
    IncomeReceipts,
    IncomeState,
    RentalIncome,
} from "../income/types";

vi.mock("@repo/design-system/fonts", () => ({
    font: { inter: { className: "font-inter" } },
}));
vi.mock("@repo/design-system/branding/stripe/logo@black.svg", () => ({
    default: { src: "/stripe-test.svg", width: 468, height: 222 },
}));
const hooks = vi.hoisted(() => ({
    currency: "AUD",
    config: vi.fn(),
    receipts: vi.fn(),
    rentalPayments: vi.fn(),
    save: vi.fn(),
    refetch: vi.fn(),
}));
vi.mock(
    "../../app/components/income/rental/payment-status",
    async (importOriginal) => ({
        ...(await importOriginal<
            typeof import("../../app/components/income/rental/payment-status")
        >()),
        useRentalPayments: hooks.rentalPayments,
    }),
);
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
    hooks.currency = "AUD";
    vi.spyOn(window, "confirm").mockReturnValue(false);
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
    hooks.rentalPayments.mockReturnValue({
        data: { timezone: "Australia/Perth", statuses: [] },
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
    vi.restoreAllMocks();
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

async function enter(label: string, value: string) {
    const input = select(label) as HTMLInputElement;
    await act(async () => {
        input.value = value;
        input.dispatchEvent(new Event("input", { bubbles: true }));
    });
}

async function tabSection(value: string) {
    const tab = [
        ...document.querySelectorAll<HTMLButtonElement>('[role="tab"]'),
    ].find((node) => node.textContent?.startsWith(value));
    if (!tab) throw new Error(`Missing tab ${value}`);
    await act(async () => tab.click());

    return tab;
}

async function submitEmployment() {
    const form = document.querySelector("[role='dialog'] form");
    if (!form) throw new Error("Missing employment form");
    await act(async () =>
        form.dispatchEvent(
            new Event("submit", { bubbles: true, cancelable: true }),
        ),
    );
}

describe("Income composition", () => {
    it.each(["AUD", "NZD", "USD"])(
        "pins new employment to %s and saves its entered amounts without foreign tax defaults",
        async (currency) => {
            hooks.currency = currency;
            await act(async () =>
                root.render(<EmploymentForm state={incomeState()} />),
            );
            await act(async () => button("Add employment").click());
            expect((select("Currency") as HTMLInputElement).value).toBe(
                currency,
            );
            await enter("Employer name", "Currency employer");
            hooks.currency = currency === "AUD" ? "USD" : "AUD";
            await act(async () =>
                root.render(<EmploymentForm state={incomeState()} />),
            );
            expect((select("Currency") as HTMLInputElement).value).toBe(
                currency,
            );
            await tabSection("Pay");
            await enter("Annual salary before tax", "100000");
            const netPay = document.querySelector<HTMLInputElement>(
                'input[name="netPay"]',
            );
            if (!netPay) throw new Error("Missing take-home pay field");
            await act(async () => {
                netPay.value = "2500";
                netPay.dispatchEvent(new Event("input", { bubbles: true }));
            });
            await enter("Next pay date", "30/10/2026");
            await tabSection("Tax & Super");
            if (currency !== "AUD") {
                expect(document.body.textContent).toContain(
                    `For ${currency}, enter your actual take-home`,
                );
                expect(
                    document
                        .querySelector('input[name="superPercent"]')
                        ?.getAttribute("type"),
                ).toBe("hidden");
            }
            await submitEmployment();
            expect(hooks.save).toHaveBeenCalledOnce();
            expect(hooks.save.mock.calls[0][0].employment).toMatchObject({
                currency,
                annualSalary: 100000,
                netPay: 2500,
                superPercent: currency === "AUD" ? 12 : null,
                claimTaxFreeThreshold: currency === "AUD",
            });
            await act(async () =>
                vi.waitFor(() =>
                    expect(window.location.pathname).toBe("/income"),
                ),
            );
            await act(async () => button("Add employment").click());
            expect((select("Currency") as HTMLInputElement).value).toBe(
                hooks.currency,
            );
        },
    );

    it("shows administrator-disabled Stripe while keeping cached status and Disconnect available", async () => {
        const state = incomeState();
        state.preferences = {
            ...state.preferences,
            stripeAvailable: false,
            stripeEnabled: false,
            stripeHasKey: true,
        };
        state.stripeConnections = [
            {
                id: "saved",
                href: "/income/stripe/saved",
                remoteId: "acct_saved",
                name: "Saved Stripe",
                livemode: true,
                disabledAt: null,
                lastSuccessAt: null,
                lastErrorCode: null,
                failureCount: 0,
                nextSyncAt: "2026-10-02T12:00:00Z",
                syncing: false,
            },
        ];
        await act(async () =>
            root.render(<StripeSection state={state} heading="Stripe" />),
        );
        expect(container.textContent).toContain(
            "Stripe is disabled by the administrator",
        );
        expect(container.textContent).toContain("Saved Stripe");
        expect(container.textContent).toContain("Disabled");
        expect(container.textContent).not.toContain("Manage key");
        expect(button("Refresh").disabled).toBe(true);
        expect(button("Disconnect").disabled).toBe(false);
        await act(async () => button("Disconnect").click());
        const submit = document.querySelector<HTMLButtonElement>(
            '[role="dialog"] button[type="submit"]',
        );
        expect(submit).not.toBeNull();
        await act(async () => submit?.click());
        expect(hooks.save).toHaveBeenCalledWith({
            action: "disconnect",
            connectionId: "saved",
        });
    });
    it("marks missing fields on every tab before submitting and clears errors as they are corrected", async () => {
        await act(async () =>
            root.render(<EmploymentForm state={incomeState()} />),
        );
        await act(async () => button("Add employment").click());
        await submitEmployment();
        expect(hooks.save).not.toHaveBeenCalled();
        expect(select("Employer name").getAttribute("aria-invalid")).toBe(
            "true",
        );
        expect(
            document.querySelector('[role="tab"][aria-selected="true"]')
                ?.textContent,
        ).toContain("Employer1");
        expect(
            [...document.querySelectorAll('[role="tab"]')].find((node) =>
                node.textContent?.startsWith("Pay2"),
            ),
        ).toBeTruthy();
        await enter("Employer name", "Example employer");
        expect(select("Employer name").hasAttribute("aria-invalid")).toBe(
            false,
        );
        await tabSection("Pay");
        await enter("Annual salary before tax", "100000");
        await enter("Next pay date", "30/10/2026");
        expect(
            document.querySelectorAll('[data-slot="form-tab-errors"]'),
        ).toHaveLength(0);
        await tabSection("Employer");
        await submitEmployment();
        expect(hooks.save).toHaveBeenCalledTimes(1);
        expect(hooks.save.mock.calls[0][0].employment).toMatchObject({
            annualSalary: 100000,
            nextPayDate: "2026-10-30",
            netPay: null,
        });
        await act(async () =>
            vi.waitFor(() => expect(window.location.pathname).toBe("/income")),
        );
    });

    it("retains planning fields across tabs, confirms hidden edits, and discards only after approval", async () => {
        await act(async () =>
            root.render(<EmploymentForm state={incomeState()} />),
        );
        await act(async () => button("Add employment").click());
        await choose("Employment type", "Part time");
        await enter("Hours", "38");
        await tabSection("Tax & Super");
        await act(async () =>
            select(
                "I make salary sacrifice superannuation contributions",
            ).click(),
        );
        await enter("Salary sacrifice super amount", "125.50");
        await tabSection("Employer");
        expect((select("Hours") as HTMLInputElement).value).toBe("38.0");
        const unload = new Event("beforeunload", { cancelable: true });
        window.dispatchEvent(unload);
        expect(unload.defaultPrevented).toBe(true);
        await act(async () => button("Cancel").click());
        expect(window.confirm).toHaveBeenCalledWith(
            "Discard your unsaved changes?",
        );
        expect(
            document.querySelector('[role="dialog"][data-open]'),
        ).not.toBeNull();
        await tabSection("Tax & Super");
        expect(
            (select("Salary sacrifice super amount") as HTMLInputElement).value,
        ).toBe("125.50");
        vi.mocked(window.confirm).mockReturnValueOnce(true);
        await act(async () => button("Cancel").click());
        await act(async () =>
            vi.waitFor(() => expect(window.location.pathname).toBe("/income")),
        );
        await act(async () => button("Add employment").click());
        expect(select("Employment type").textContent).toContain("Full time");
        await tabSection("Tax & Super");
        expect(
            document.querySelector('input[name="salarySacrificeAmount"]'),
        ).toBeNull();
        expect(hooks.save).not.toHaveBeenCalled();
    });
    it("submits employer, regular pay and collapsed optional fields together with a request identity", async () => {
        hooks.currency = "NZD";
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
            proRataCasualHours: 38,
            proRataCasualUnit: "hour",
            proRataCasualPeriod: "fortnight",
            salarySacrificeAmount: 125.5,
            salarySacrificeFrequency: "2w",
            voluntarySuperAmount: 4000.25,
        };
        employment.type = "part";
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
        expect(
            [...document.querySelectorAll('[role="alert"]')].map(
                (node) => node.textContent,
            ),
        ).toEqual([]);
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
                type: "part",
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
                proRataCasualHours: 38,
                proRataCasualUnit: "hour",
                proRataCasualPeriod: "fortnight",
                salarySacrificeAmount: 125.5,
                salarySacrificeFrequency: "2w",
                voluntarySuperAmount: 4000.25,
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
        await tabSection("Stripe");
        expect(hooks.config).toHaveBeenLastCalledWith(1, true);
        expect(container.textContent).toContain("Connect a Stripe account");
        await tabSection("Rental income");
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
        expect(container.textContent).toContain("couldn’t be loaded");
        expect(container.textContent).not.toContain("Income is unavailable");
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
        expect(container.textContent).toContain("Start with a rental property");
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
            "receipts",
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
            "receipts",
        );
        await choose("Payment source", "Bank feeds");
        expect(hooks.receipts).toHaveBeenLastCalledWith(
            expect.any(String),
            expect.any(String),
            "bank",
            1,
            "live",
            "receipts",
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

describe("rental agreement tabs", () => {
    const rental: RentalIncome = {
        id: "01ARZ3NDEKTSV4RRFFQ69G5FAV",
        name: "Apartment tenancy",
        propertyId: "01ARZ3NDEKTSV4RRFFQ69G5FAW",
        propertyName: "Apartment",
        amount: 550,
        currency: "AUD",
        frequency: "week",
        startDate: "2026-01-01",
        endDate: null,
        nextDue: "2026-10-20",
        linkedAccountId: null,
        paymentProvider: "bank",
    };

    it("reports required fields on the unvisited payments tab", async () => {
        await act(async () =>
            root.render(
                <RentalForm state={incomeState()} initiallyOpen url={false} />,
            ),
        );
        await submitEmployment();
        expect(hooks.save).not.toHaveBeenCalled();
        expect(
            document
                .querySelector('input[name="amount"]')
                ?.getAttribute("aria-invalid"),
        ).toBe("true");
        const payments = [...document.querySelectorAll('[role="tab"]')].find(
            (node) => node.textContent?.startsWith("Rent & payments"),
        );
        expect(payments?.textContent).toContain("1");
    });

    it("requires existing agreements to explicitly choose a tracking source", async () => {
        await act(async () =>
            root.render(
                <RentalForm
                    state={incomeState()}
                    rental={{ ...rental, paymentProvider: undefined }}
                    initiallyOpen
                    url={false}
                />,
            ),
        );
        await submitEmployment();
        expect(hooks.save).not.toHaveBeenCalled();
        await tabSection("Rent & payments");
        expect(select("Track payments from").getAttribute("aria-invalid")).toBe(
            "true",
        );
        await choose("Track payments from", "Stripe payments");
        await submitEmployment();
        expect(hooks.save).toHaveBeenCalledWith(
            expect.objectContaining({
                rental: expect.objectContaining({ paymentProvider: "stripe" }),
            }),
        );
    });

    it("explains overdue amounts and tracking dates in an expandable native control", async () => {
        const status = reconcileRentalPayments(rental, [], "2026-10-21");
        await act(async () =>
            root.render(
                <RentalPaymentDetails
                    status={status}
                    timezone="Australia/Perth"
                />,
            ),
        );
        expect(container.querySelector("summary")?.textContent).toContain(
            "$550.00 overdue",
        );
        expect(container.textContent).toContain("Tracking from");
        expect(container.textContent).toContain(
            "No settled payments have been matched",
        );
        expect(
            container.querySelector('a[href="/income?section=receipts"]'),
        ).not.toBeNull();
    });

    it("preserves hidden payment edits, confirms discard and submits both tabs", async () => {
        await act(async () =>
            root.render(
                <RentalForm
                    state={incomeState()}
                    rental={{ ...rental, paymentStartDate: "2026-10-15" }}
                    initiallyOpen
                    url={false}
                />,
            ),
        );
        await tabSection("Rent & payments");
        await enter("Rent", "625");
        await tabSection("Agreement");
        await act(async () => button("Cancel").click());
        expect(window.confirm).toHaveBeenCalled();
        expect(
            document.querySelector('[role="dialog"][data-open]'),
        ).not.toBeNull();
        await submitEmployment();
        expect(hooks.save).toHaveBeenCalledWith(
            expect.objectContaining({
                action: "rental.update",
                id: rental.id,
                rental: expect.objectContaining({
                    amount: 625,
                    name: rental.name,
                    propertyId: rental.propertyId,
                    nextDue: rental.nextDue,
                    paymentStartDate: "2026-10-15",
                }),
            }),
        );
    });
    it("explains advance payments and paused notifications when the cached source needs review", async () => {
        const status = reconcileRentalPayments(
            { ...rental, paymentStartDate: "2026-10-15" },
            [],
            "2026-10-21",
        );
        await act(async () =>
            root.render(
                <RentalPaymentDetails
                    status={{
                        ...status,
                        status: "review",
                        reviewReason:
                            "The rent source needs a complete sync today.",
                    }}
                    timezone="Australia/Perth"
                />,
            ),
        );
        expect(container.querySelector("summary")?.textContent).toContain(
            "need review",
        );
        expect(container.textContent).toContain("received from 15 Oct 2026");
        expect(container.textContent).toContain("rent paid in advance");
        expect(container.textContent).toContain(
            "Missed-rent notifications are paused",
        );
    });

    it("shows a cross-tab error when rent falls outside the agreement dates", async () => {
        await act(async () =>
            root.render(
                <RentalForm
                    state={incomeState()}
                    rental={rental}
                    initiallyOpen
                    url={false}
                />,
            ),
        );
        const end = document.querySelector<HTMLInputElement>(
            'input[id][placeholder="DD/MM/YYYY"][name="endDate-display"]',
        );
        const endLabel = [...document.querySelectorAll("label")].find((node) =>
            node.textContent?.startsWith("Agreement ends"),
        );
        const input =
            end ??
            ((endLabel &&
                document.getElementById(endLabel.htmlFor)) as HTMLInputElement);
        await act(async () => {
            input.value = "01/02/2026";
            input.dispatchEvent(new Event("input", { bubbles: true }));
        });
        await submitEmployment();
        expect(hooks.save).not.toHaveBeenCalled();
        expect(document.body.textContent).toContain(
            "Due date must be within the rental dates",
        );
    });
});

vi.mock("@/app/context/instance-config", () => ({
    useInstanceIdentity: () => ({
        currency: hooks.currency,
        brandfetchClientId: "test-client-id",
        instanceName: "Stash",
    }),
}));
