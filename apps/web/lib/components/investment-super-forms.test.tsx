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

import { DividendDialog } from "../../app/components/wealth/investments/dividend-dialog";
import { unitPrice } from "../../app/components/wealth/investments/format";
import { HoldingActions } from "../../app/components/wealth/investments/holding-actions";
import { PriceDialog } from "../../app/components/wealth/investments/price-dialog";
import { TradeDialog } from "../../app/components/wealth/investments/trade-dialog";
import { SuperAccountActions } from "../../app/components/wealth/super/account-actions";
import { SuperDialog } from "../../app/components/wealth/super/super-dialog";
import type { Holding, SuperAccount } from "../wealth/types";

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
const save = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
vi.mock("@/lib/wealth/client", () => ({ useWealthCommand: () => save }));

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
    save.mockClear();
    vi.spyOn(window, "confirm").mockReturnValue(false);
    window.history.replaceState(null, "", "/investments");
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
});
afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.restoreAllMocks();
});

function element<T extends HTMLElement>(selector: string) {
    const node = document.querySelector<T>(selector);
    if (!node) throw new Error(`Missing ${selector}`);

    return node;
}
async function enter(name: string, value: string) {
    await act(async () => {
        const input = element<HTMLInputElement>(`input[name="${name}"]`);
        input.value = value;
        input.dispatchEvent(new Event("input", { bubbles: true }));
    });
}
async function clickText(selector: string, text: string) {
    const node = [...document.querySelectorAll<HTMLElement>(selector)].find(
        (item) => item.textContent?.trim().startsWith(text),
    );
    if (!node) throw new Error(`Missing ${text}`);
    await act(async () => node.click());
}
async function submit() {
    await act(async () =>
        element<HTMLFormElement>('[role="dialog"] form').dispatchEvent(
            new Event("submit", { bubbles: true, cancelable: true }),
        ),
    );
}
const holding: Holding = {
    id: "01ARZ3NDEKTSV4RRFFQ69G5FAV",
    symbol: "ASX:VAS",
    name: "Australian Shares ETF",
    type: "etf",
    currency: "AUD",
    units: 12.5,
    currentPrice: 100,
    priceDate: "2026-10-01",
};
const account: SuperAccount = {
    id: "01ARZ3NDEKTSV4RRFFQ69G5FAW",
    name: "Super fund",
    currency: "AUD",
    balance: 12000,
    balanceDate: "2026-10-01",
};

describe("investment and super dialogs", () => {
    it("defaults crypto prices to manual and discards an unsaved Pro choice when reopened", async () => {
        await act(async () =>
            root.render(
                <PriceDialog
                    holding={{ ...holding, type: "crypto", symbol: "BTC" }}
                    url={false}
                />,
            ),
        );
        await clickText('button[aria-label="Update price for BTC"]', "");
        expect(element<HTMLInputElement>('input[name="price"]').value).toBe(
            "100",
        );
        await clickText('[role="combobox"]', "Enter a price");
        await clickText('[role="option"]', "Stash Pro");
        expect(document.querySelector('input[name="price"]')).toBeNull();
        vi.mocked(window.confirm).mockReturnValue(true);
        await clickText("button", "Cancel");
        await clickText('button[aria-label="Update price for BTC"]', "");
        expect(element<HTMLInputElement>('input[name="price"]').value).toBe(
            "100",
        );
        await submit();
        expect(save).toHaveBeenCalledWith(
            expect.objectContaining({ action: "investment.price", price: 100 }),
        );
    });

    it("keeps a Pro holding's recorded price when a quote is unavailable and saves only its source choice", async () => {
        await act(async () =>
            root.render(
                <PriceDialog
                    holding={{
                        ...holding,
                        type: "crypto",
                        symbol: "BTC",
                        priceSource: "stash_pro",
                        priceObservedAt: null,
                    }}
                    initiallyOpen
                    url={false}
                />,
            ),
        );
        expect(document.body.textContent).toContain(
            "Keeping the recorded price",
        );
        expect(document.querySelector('input[name="price"]')).toBeNull();
        await submit();
        expect(save).toHaveBeenCalledWith(
            expect.objectContaining({
                action: "investment.pricing",
                id: holding.id,
                source: "stash_pro",
            }),
        );
    });
    it("keeps sub-cent prices visible and saves their full precision", async () => {
        expect(unitPrice(0.00000321, "USD")).toMatch(
            /(?:USD\s|US\$)0\.00000321/,
        );
        await act(async () =>
            root.render(
                <PriceDialog holding={holding} initiallyOpen url={false} />,
            ),
        );
        await enter("price", "0.00000321");
        await submit();
        expect(save).toHaveBeenCalledWith(
            expect.objectContaining({
                action: "investment.price",
                id: holding.id,
                price: 0.00000321,
            }),
        );
    });

    it("saves distribution cash, withholding and franking separately", async () => {
        await act(async () =>
            root.render(
                <DividendDialog holding={holding} initiallyOpen url={false} />,
            ),
        );
        await enter("amount", "100");
        await enter("withheld", "20");
        await enter("franking", "15");
        await submit();
        expect(save).toHaveBeenCalledWith(
            expect.objectContaining({
                action: "investment.dividend",
                holdingId: holding.id,
                amount: 100,
                withheld: 20,
                franking: 15,
            }),
        );
    });

    it("validates unvisited trade fields and retains edits across tabs", async () => {
        await act(async () =>
            root.render(<TradeDialog initiallyOpen url={false} />),
        );
        await submit();
        expect(save).not.toHaveBeenCalled();
        expect(
            element('input[name="units"]').getAttribute("aria-invalid"),
        ).toBe("true");
        expect(
            element('input[name="price"]').getAttribute("aria-invalid"),
        ).toBe("true");
        expect(
            [...document.querySelectorAll('[role="tab"]')].find((node) =>
                node.textContent?.startsWith("Trade & fees"),
            )?.textContent,
        ).toContain("2");
        await enter("name", "Australian Shares ETF");
        await enter("symbol", "asx:vas");
        await clickText('[role="tab"]', "Trade & fees");
        await enter("units", "12.5");
        await enter("price", "100");
        await enter("fees", "9.5");
        await clickText('[role="tab"]', "Holding");
        await clickText("button", "Cancel");
        expect(window.confirm).toHaveBeenCalled();
        await submit();
        expect(save).toHaveBeenCalledWith(
            expect.objectContaining({
                action: "investment.trade",
                symbol: "ASX:VAS",
                type: "etf",
                currency: "AUD",
                side: "buy",
                units: 12.5,
                price: 100,
                fees: 9.5,
            }),
        );
    });

    it.each(["Record trade", "Update price", "Record distribution"])(
        "opens %s from a holding menu without losing the dialog",
        async (action) => {
            await act(async () =>
                root.render(<HoldingActions holding={holding} />),
            );
            await act(async () =>
                element<HTMLButtonElement>(
                    'button[aria-label="Actions for ASX:VAS"]',
                ).click(),
            );
            await clickText('[role="menuitem"]', action);
            expect(element('[role="dialog"]').textContent).toContain(
                holding.name,
            );
            expect(document.querySelector('[role="menu"]')).toBeNull();
            await clickText("button", "Cancel");
            expect(
                document.querySelector('[role="dialog"][data-open]'),
            ).toBeNull();
        },
    );

    it("keeps the selected fund when recording a contribution from its menu", async () => {
        await act(async () =>
            root.render(<SuperAccountActions account={account} />),
        );
        await act(async () =>
            element<HTMLButtonElement>(
                'button[aria-label="Actions for Super fund"]',
            ).click(),
        );
        await clickText('[role="menuitem"]', "Record contribution");
        await enter("amount", "100");
        await enter("tax", "15");
        await submit();
        expect(save).toHaveBeenCalledWith(
            expect.objectContaining({
                action: "super.contribution",
                accountId: account.id,
                amount: 100,
                tax: 15,
                type: "employer",
            }),
        );
    });

    it("updates the account name, currency and statement balance together", async () => {
        await act(async () =>
            root.render(
                <SuperDialog account={account} initiallyOpen url={false} />,
            ),
        );
        await enter("name", "Updated fund");
        await enter("balance", "12500");
        await submit();
        expect(save).toHaveBeenCalledWith(
            expect.objectContaining({
                action: "super.update",
                id: account.id,
                account: {
                    name: "Updated fund",
                    balance: 12500,
                    currency: "AUD",
                    balanceDate: account.balanceDate,
                },
            }),
        );
    });
});
