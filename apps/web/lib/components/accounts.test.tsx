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

import { AccountsPage } from "../../app/components/wealth/accounts/accounts-page";
import type { BankAccount } from "../wealth/types";

vi.mock("@repo/design-system/fonts", () => ({
    font: { inter: { className: "font-inter" } },
}));
vi.mock("@/app/context/instance-config", () => ({
    useInstanceIdentity: () => ({
        currency: "AUD",
        brandfetchClientId: "test-client-id",
        instanceName: "Stash",
    }),
}));
vi.mock("@/app/context/user/use-user", () => ({
    useUser: () => ({ user: { currency: "AUD" } }),
}));

const refetch = vi.fn();
const scroll = vi.fn();
const query = vi.hoisted(() => vi.fn());
const save = vi.hoisted(() => vi.fn());
vi.mock("@/lib/wealth/client", () => ({
    useWealth: query,
    useWealthCommand: () => save,
}));

const accounts: BankAccount[] = [
    {
        id: "account_01M4QMYT73B7FANB0FQAXJ2601",
        name: "Everyday",
        type: "transaction",
        currency: "AUD",
        number: "xx1234",
        balance: 1200,
        institution: "Bank One",
        freshness: "fresh",
        observedAt: new Date().toISOString(),
    },
    {
        id: "account_01M4QMYT73B7FANB0FQAXJ2602",
        name: "Saver",
        type: "savings",
        currency: "AUD",
        number: "xx5678",
        balance: 3400,
        institution: "Bank One",
        freshness: "stale",
        observedAt: "2020-01-01T00:00:00Z",
    },
    {
        id: "account_01M4QMYT73B7FANB0FQAXJ2603",
        name: "Travel",
        type: "transaction",
        currency: "USD",
        number: "xx9012",
        balance: null,
        institution: "Bank Two",
        freshness: "unavailable",
        observedAt: null,
    },
];

interface QueryState {
    data:
        | {
              accounts: BankAccount[];
              pagination: {
                  accounts: {
                      page: number;
                      total: number;
                      limit: number;
                      hasMore: boolean;
                  };
              };
          }
        | undefined;
    error: Error | null;
    isFetching: boolean;
}
let state: QueryState;
let root: Root;
let container: HTMLDivElement;

beforeAll(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    HTMLElement.prototype.scrollIntoView = scroll;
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
    save.mockReset().mockResolvedValue({ success: true });
    window.history.replaceState(null, "", "/accounts");
    state = {
        data: {
            accounts,
            pagination: {
                accounts: { page: 1, total: 3, limit: 100, hasMore: false },
            },
        },
        error: null,
        isFetching: false,
    };
    query.mockImplementation(() => ({ ...state, refetch }));
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
});
afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.useRealTimers();
});

function button(text: string) {
    const element = [
        ...document.querySelectorAll<HTMLButtonElement>("button"),
    ].find(
        (item) =>
            item.textContent?.trim() === text ||
            item.getAttribute("aria-label") === text,
    );
    if (!element) throw new Error(`Missing button: ${text}`);

    return element;
}
function accountLinks() {
    return [
        ...container.querySelectorAll<HTMLAnchorElement>('a[id^="account-"]'),
    ];
}
async function render() {
    await act(async () => root.render(<AccountsPage />));
}

async function nickname(value: string) {
    const field = document.querySelector<HTMLInputElement>(
        'input[name="nickname"]',
    );
    if (!field) throw new Error("Nickname field missing");
    await act(async () => {
        Object.getOwnPropertyDescriptor(
            HTMLInputElement.prototype,
            "value",
        )?.set?.call(field, value);
        field.dispatchEvent(new Event("input", { bubbles: true }));
        field.dispatchEvent(new Event("change", { bubbles: true }));
    });
}

it("saves a nickname from an action separate from the transaction link", async () => {
    await render();
    expect(button("Nickname Everyday").closest("a")).toBeNull();
    await act(async () => button("Nickname Everyday").click());
    await nickname(" Daily spending ");
    await act(async () => button("Save").click());
    expect(save).toHaveBeenCalledWith({
        action: "account.nickname",
        id: "account_01M4QMYT73B7FANB0FQAXJ2601",
        nickname: "Daily spending",
        requestId: expect.any(String),
    });
});

it("clears a nickname and retains a failed edit for retry", async () => {
    if (state.data)
        state.data.accounts = [
            {
                ...accounts[0],
                name: "Daily spending",
                nickname: "Daily spending",
                bankName: "Everyday",
            },
        ];
    save.mockRejectedValueOnce(new Error("Please try again"));
    await render();
    await act(async () => button("Nickname Daily spending").click());
    expect(document.querySelector('input[name="nickname"]')).toHaveProperty(
        "value",
        "Daily spending",
    );
    await nickname("");
    await act(async () => button("Save").click());
    expect(document.querySelector('[role="alert"]')?.textContent).toContain(
        "Please try again",
    );
    expect(document.querySelector('input[name="nickname"]')).toHaveProperty(
        "value",
        "",
    );
    await act(async () => button("Save").click());
    expect(save.mock.calls[0][0]).toMatchObject({
        action: "account.nickname",
        nickname: null,
    });
    expect(save.mock.calls[1][0]).toEqual(save.mock.calls[0][0]);
});
async function search(value: string) {
    const input = container.querySelector<HTMLInputElement>(
        'input[type="search"]',
    );
    if (!input) throw new Error("Account search missing");
    await act(async () => {
        Object.getOwnPropertyDescriptor(
            HTMLInputElement.prototype,
            "value",
        )?.set?.call(input, value);
        input.dispatchEvent(new Event("input", { bubbles: true }));
    });
}
function selectTrigger(label: string) {
    const labelElement = [...container.querySelectorAll("label")].find(
        (item) => item.textContent === label,
    );
    const trigger =
        labelElement && document.getElementById(labelElement.htmlFor);
    if (!trigger) throw new Error(`Missing filter: ${label}`);

    return trigger;
}
async function choose(label: string, option: string) {
    await act(async () => selectTrigger(label).click());
    const item = [
        ...document.querySelectorAll<HTMLElement>('[role="option"]'),
    ].find((element) => element.textContent === option);
    if (!item) throw new Error(`Missing option: ${option}`);
    await act(async () => item.click());
}

describe("Accounts", () => {
    it("shares one query between refresh and content and preserves account destinations and currency labels", async () => {
        await render();
        expect(query).toHaveBeenCalledTimes(1);
        expect(accountLinks().map((link) => link.getAttribute("href"))).toEqual(
            [
                "/transactions?account=account_01M4QMYT73B7FANB0FQAXJ2601",
                "/transactions?account=account_01M4QMYT73B7FANB0FQAXJ2602",
                "/transactions?account=account_01M4QMYT73B7FANB0FQAXJ2603",
            ],
        );
        expect(accountLinks()[0].textContent).not.toContain("(AUD)");
        expect(accountLinks()[2].textContent).toContain("(USD)");
        await act(async () => button("Refresh balances").click());
        expect(refetch).toHaveBeenCalledTimes(1);
    });
    it("filters loaded accounts, opens collapsed matches, and resets both dropdown labels and results", async () => {
        await render();
        await act(async () => button("Collapse all").click());
        expect(accountLinks()).toHaveLength(0);
        await search("bank one");
        expect(accountLinks()).toHaveLength(2);
        await choose("Account type", "Savings");
        await choose("Balance status", "Needs attention");
        expect(accountLinks().map((link) => link.id)).toEqual([
            "account-account_01M4QMYT73B7FANB0FQAXJ2602",
        ]);
        await act(async () => button("Clear filters").click());
        expect(accountLinks()).toHaveLength(3);
        expect(selectTrigger("Account type").textContent).toContain(
            "All types",
        );
        expect(selectTrigger("Balance status").textContent).toContain(
            "All balances",
        );
        expect(
            container.querySelector<HTMLInputElement>('input[type="search"]')
                ?.value,
        ).toBe("");
    });
    it("toggles individual groups and expands all groups", async () => {
        await render();
        const group = container.querySelector<HTMLButtonElement>(
            '[data-slot="trigger"] > button[aria-expanded]',
        );
        if (!group) throw new Error("Missing account group");
        await act(async () => group.click());
        expect(group.getAttribute("aria-expanded")).toBe("false");
        expect(accountLinks()).toHaveLength(1);
        await act(async () => button("Collapse all").click());
        expect(accountLinks()).toHaveLength(0);
        await act(async () => button("Expand all").click());
        expect(accountLinks()).toHaveLength(3);
    });
    it("offers reset for unmatched filters and shows the first-sync explanation for an empty collection", async () => {
        await render();
        await search("does not exist");
        expect(container.textContent).toContain(
            "No accounts match these filters",
        );
        await act(async () => button("Clear filters").click());
        expect(accountLinks()).toHaveLength(3);
        if (!state.data) throw new Error("Missing test data");
        state.data = {
            accounts: [],
            pagination: {
                accounts: { page: 1, total: 0, limit: 100, hasMore: false },
            },
        };
        await render();
        expect(container.textContent).toContain("No bank accounts yet");
        expect(container.textContent).toContain(
            "first bank-feed synchronisation",
        );
    });
    it("keeps the page heading during loading and retries initial errors", async () => {
        state.data = undefined;
        state.isFetching = true;
        await render();
        expect(container.querySelector("h1")?.textContent).toBe("Accounts");
        expect(container.textContent).toContain(
            "Loading your financial information",
        );
        expect(button("Refreshing...").disabled).toBe(true);
        state.isFetching = false;
        state.error = new Error("The service is unavailable.");
        await render();
        expect(
            container.querySelector('[role="alert"]')?.textContent,
        ).toContain("couldn't be loaded");
        expect(container.textContent).not.toContain(
            "The service is unavailable.",
        );
        await act(async () => button("Try again").click());
        expect(refetch).toHaveBeenCalledTimes(1);
    });
    it("retains loaded balances after a failed refresh", async () => {
        state.error = new Error("Network error");
        await render();
        expect(accountLinks()).toHaveLength(3);
        expect(container.textContent).toContain(
            "These are the last loaded balances",
        );
        expect(container.querySelector('[role="alert"]')).toBeNull();
    });
    it("resets filters and collapse state when changing pages", async () => {
        if (!state.data) throw new Error("Missing test data");
        state.data.pagination.accounts.hasMore = true;
        await render();
        await choose("Account type", "Savings");
        await act(async () => button("Collapse all").click());
        await act(async () => button("Next").click());
        expect(query).toHaveBeenLastCalledWith(2, "portfolio");
        expect(accountLinks()).toHaveLength(3);
        expect(selectTrigger("Account type").textContent).toContain(
            "All types",
        );
    });
    it("seeks a linked account on the next page and focuses its mounted row", async () => {
        vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
        window.history.replaceState(
            null,
            "",
            "/accounts#account-account_01M4QMYT73B7FANB0FQAXJ2603",
        );
        query.mockImplementation((page: number) => ({
            ...state,
            refetch,
            data: {
                accounts: page === 1 ? accounts.slice(0, 2) : accounts.slice(2),
                pagination: {
                    accounts: { page, total: 3, limit: 2, hasMore: page === 1 },
                },
            },
        }));
        await render();
        expect(query).toHaveBeenLastCalledWith(2, "portfolio");
        expect(document.activeElement?.id).toBe(
            "account-account_01M4QMYT73B7FANB0FQAXJ2603",
        );
        expect(document.activeElement?.hasAttribute("data-linked-record")).toBe(
            true,
        );
        expect(scroll).toHaveBeenCalledTimes(1);
        await act(async () => vi.advanceTimersByTime(500));
        expect(document.activeElement?.id).toBe(
            "account-account_01M4QMYT73B7FANB0FQAXJ2603",
        );
        expect(container.querySelector("[data-linked-record]")).toBeNull();
    });
    it("opens and closes the server-composed account explanation", async () => {
        await render();
        await act(async () => button("About connected accounts").click());
        expect(
            document.querySelector('[data-slot="popover-content"][data-open]')
                ?.textContent,
        ).toContain("These are saved bank-feed observations");
        await act(async () => button("Close explanation").click());
        expect(
            document.querySelector('[data-slot="popover-content"][data-open]'),
        ).toBeNull();
    });
});
