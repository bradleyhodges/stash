import type { RoutedEntry } from "@repo/shared/budget/allocation-types";
import type { PlanOccurrence } from "@repo/shared/budget/types";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { BillsCalendar } from "../../app/components/wealth/bills/calendar";
import { BillsPaymentDialog } from "../../app/components/wealth/bills/payment-dialog";
import { calendarWeek } from "../income/calendar";

const mocks = vi.hoisted(() => ({ save: vi.fn() }));
vi.mock("@/lib/wealth/budget-plan", () => ({
    useBudgetPlanCommand: () => mocks.save,
}));
vi.mock("../../app/components/wealth/bills/payment-day", () => ({
    PaymentDayNotice: () => <p>Holiday guidance</p>,
}));
vi.mock("@repo/design-system/fonts", () => ({
    font: { inter: { className: "" }, figtree: { className: "" } },
}));

const entry: RoutedEntry = {
    id: "budget:budget_01ARZ3NDEKTSV4RRFFQ69G5FA1",
    sourceId: "budget_01ARZ3NDEKTSV4RRFFQ69G5FA1",
    source: "budget",
    name: "Internet",
    detail: "Monthly bill",
    href: "/budget/budget_01ARZ3NDEKTSV4RRFFQ69G5FA1",
    direction: "expense",
    currency: "AUD",
    amount: 95,
    frequency: "month",
    monthlyAmount: 95,
    startDate: null,
    endDate: null,
    active: true,
    schedule: { kind: "monthly", anchor: "2026-10-15", months: 1, days: [15] },
    issue: null,
    category: "Home & utilities",
    merchant: "Internet provider",
    accountId: "account-1",
    fundingSourceKey: null,
};
const occurrence: PlanOccurrence = {
    id: `${entry.id}:2026-10-15`,
    date: "2026-10-15",
    entry: { ...entry, name: "Old name", amount: 80 },
};
let root: Root;
let container: HTMLDivElement;

beforeAll(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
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
    mocks.save.mockReset().mockResolvedValue({ success: true });
    history.replaceState({}, "", "/bills");
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
});
afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
});

function button(label: string) {
    const node = [
        ...document.querySelectorAll<HTMLButtonElement>("button"),
    ].find((node) => node.textContent === label);
    if (!node) throw new Error(`Missing ${label}`);

    return node;
}
function checkbox(index: number) {
    const node =
        document.querySelectorAll<HTMLElement>('[role="checkbox"]')[index];
    if (!node) throw new Error(`Missing checkbox ${index}`);

    return node;
}
async function renderDialog(
    current = entry,
    asOf = "2026-10-14",
    onClose = vi.fn(),
) {
    await act(async () =>
        root.render(
            <BillsPaymentDialog
                occurrence={occurrence}
                entry={current}
                asOf={asOf}
                account={{
                    id: "account-1",
                    name: "Bills account",
                    currency: "AUD",
                    type: "transaction",
                    institution: null,
                }}
                editHref={`/budget?item=${encodeURIComponent(entry.id)}#items`}
                onClose={onClose}
            />,
        ),
    );
}

it("opens occurrence details from either calendar layout without navigating", async () => {
    const onSelect = vi.fn();
    const start = new Date(2026, 9, 1, 12);

    // Anchor the grid to the occurrence month regardless of the test runner's date
    await act(async () =>
        root.render(
            <BillsCalendar
                title="October 2026"
                start={start}
                week={calendarWeek(0, start.getDay())}
                occurrences={[occurrence]}
                onPrevious={vi.fn()}
                onCurrent={vi.fn()}
                onNext={vi.fn()}
                onSelect={onSelect}
            />,
        ),
    );

    // Both the month grid and the compact list should open the same dated payment
    const buttons = container.querySelectorAll<HTMLButtonElement>(
        'button[aria-haspopup="dialog"]',
    );
    expect(buttons).toHaveLength(2);
    expect(
        [...buttons].filter((node) => node.closest('[role="gridcell"]')),
    ).toHaveLength(1);

    for (const node of buttons) {
        expect(node.getAttribute("aria-label")).toContain("15 Oct 2026");
        onSelect.mockClear();

        await act(async () => node.click());

        expect(onSelect).toHaveBeenCalledExactlyOnceWith(occurrence);
        expect(location.pathname).toBe("/bills");
    }

    expect(container.querySelectorAll("a")).toHaveLength(0);
});

it("opens a fifth payment from the desktop calendar overflow menu", async () => {
    const onSelect = vi.fn();
    const start = new Date(2026, 9, 1, 12);
    const payments = Array.from({ length: 5 }, (_, index) => ({
        ...occurrence,
        id: `payment-${index}`,
        entry: { ...occurrence.entry, name: `Bill ${index + 1}` },
    }));

    await act(async () =>
        root.render(
            <BillsCalendar
                title="October 2026"
                start={start}
                week={calendarWeek(0, start.getDay())}
                occurrences={payments}
                onPrevious={vi.fn()}
                onCurrent={vi.fn()}
                onNext={vi.fn()}
                onSelect={onSelect}
            />,
        ),
    );

    // Select the overflow item from the portal, independently of the mobile payment list
    expect(container.querySelector('[role="grid"]')?.textContent).not.toContain(
        "Bill 5",
    );
    await act(async () => button("+1 more").click());
    const item = document.querySelector<HTMLElement>('[role="menuitem"]');
    expect(item?.textContent).toContain("Bill 5");
    await act(async () => item?.click());
    expect(onSelect).toHaveBeenCalledExactlyOnceWith(payments[4]);
});

it("uses current source details and defaults reminders off without implying payment", async () => {
    await renderDialog();
    const dialog = document.querySelector('[role="dialog"]');
    expect(dialog?.textContent).toContain("Internet");
    expect(dialog?.textContent).toContain("$95.00");
    expect(dialog?.textContent).not.toContain("Old name");
    expect(dialog?.textContent).not.toContain("$80.00");
    expect(dialog?.textContent).toContain("15 Oct 2026");
    expect(dialog?.textContent).toContain("Upcoming scheduled payment");
    expect(dialog?.textContent).toContain(
        "does not confirm that money has moved",
    );
    expect(dialog?.textContent).toContain("Internet provider");
    expect(dialog?.textContent).toContain("Bills account");
    expect(checkbox(0).getAttribute("aria-checked")).toBe("true");
    expect(checkbox(1).getAttribute("aria-checked")).toBe("false");
    expect(button("Save preferences").disabled).toBe(true);
    expect(
        dialog?.querySelector('a[href="/settings/notifications"]'),
    ).not.toBeNull();
    expect(dialog?.querySelector('a[href$="#items"]')?.textContent).toBe(
        "Edit budget item",
    );
    expect(location.pathname).toBe("/bills");
    expect(mocks.save).not.toHaveBeenCalled();
});

it("refreshes untouched preferences and identifies past and same-day schedules", async () => {
    await renderDialog();
    await renderDialog({ ...entry, showInBillsCalendar: false }, "2026-10-16");
    expect(checkbox(0).getAttribute("aria-checked")).toBe("false");
    expect(document.body.textContent).toContain("Past scheduled payment");
    await renderDialog({ ...entry, showInBillsCalendar: false }, "2026-10-15");
    expect(document.body.textContent).toContain("Scheduled today");
    expect(mocks.save).not.toHaveBeenCalled();
});

it("keeps reminders independent and saves both preferences in one request", async () => {
    const closed = vi.fn();
    await renderDialog(entry, "2026-10-14", closed);
    await act(async () => checkbox(0).click());
    await act(async () => checkbox(1).click());
    expect(checkbox(0).getAttribute("aria-checked")).toBe("false");
    expect(checkbox(1).getAttribute("aria-checked")).toBe("true");
    expect(mocks.save).not.toHaveBeenCalled();
    await act(async () => button("Save preferences").click());
    expect(mocks.save).toHaveBeenCalledExactlyOnceWith({
        action: "calendar.save",
        requestId: expect.any(String),
        preferences: {
            sourceKey: entry.id,
            showInBillsCalendar: false,
            notifyUpcomingPayments: true,
        },
    });
    expect(closed).toHaveBeenCalledOnce();
    expect(location.pathname).toBe("/bills");
});

it("keeps failed edits open for retry and disables dismissal during a save", async () => {
    let rejectSave!: (error: Error) => void;
    mocks.save.mockReturnValueOnce(
        new Promise<never>((_, reject) => {
            rejectSave = reject;
        }),
    );
    const closed = vi.fn();
    await renderDialog(entry, "2026-10-14", closed);
    await act(async () => checkbox(1).click());
    await act(async () => button("Save preferences").click());
    expect(button("Cancel").disabled).toBe(true);
    expect(checkbox(1).getAttribute("aria-disabled")).toBe("true");
    await act(async () => checkbox(0).click());
    expect(checkbox(0).getAttribute("aria-checked")).toBe("true");
    expect(document.querySelector('form[aria-busy="true"]')).not.toBeNull();
    await act(async () => rejectSave(new Error("Unable to save preferences")));
    expect(document.querySelector('[role="alert"]')?.textContent).toBe(
        "Unable to save preferences",
    );
    expect(checkbox(1).getAttribute("aria-checked")).toBe("true");
    expect(closed).not.toHaveBeenCalled();
    const failedRequest = mocks.save.mock.calls[0]?.[0];
    await act(async () => button("Save preferences").click());
    expect(mocks.save).toHaveBeenLastCalledWith(failedRequest);
    expect(closed).toHaveBeenCalledOnce();
});

it("discards changed preferences without saving", async () => {
    vi.spyOn(window, "confirm").mockReturnValueOnce(true);
    const closed = vi.fn();
    await renderDialog(entry, "2026-10-14", closed);
    await act(async () => checkbox(1).click());
    await act(async () => button("Cancel").click());
    expect(closed).toHaveBeenCalledOnce();
    expect(mocks.save).not.toHaveBeenCalled();
});
