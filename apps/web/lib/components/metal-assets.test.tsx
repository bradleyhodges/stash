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

import { AssetCard } from "../../app/components/wealth/assets/asset-card";
import { AssetDialog } from "../../app/components/wealth/assets/asset-dialog";
import { readAssetDetails } from "../../app/components/wealth/assets/detail-values";
import { metalPriceDateLabel } from "../../app/components/wealth/assets/metal-value";
import { OtherAssetFields } from "../../app/components/wealth/assets/other-asset-fields";
import { ValueDialog } from "../../app/components/wealth/assets/value-dialog";
import { fieldNumber } from "../../app/components/wealth/forms/values";
import type { Asset } from "../wealth/types";

const mocks = vi.hoisted(() => ({
    currency: "AUD",
    query: vi.fn(),
    save: vi.fn(),
    refetch: vi.fn(),
}));
vi.mock("@/app/context/instance-config", () => ({
    useInstanceIdentity: () => ({
        currency: mocks.currency,
        brandfetchClientId: "",
        instanceName: "Stash",
    }),
}));
vi.mock("@tanstack/react-query", () => ({ useQuery: mocks.query }));
vi.mock("@/lib/wealth/client", () => ({
    useWealthCommand: () => mocks.save,
    useWealth: () => ({ data: { accounts: [] } }),
}));
vi.mock("@repo/design-system/fonts", () => ({
    font: { inter: { className: "font-inter" } },
}));

const asset: Asset = {
    id: "asset_01M4QMYT73B7FANB0FQAXJ2601",
    kind: "other",
    name: "Gold bar",
    currency: "AUD",
    purchaseValue: 2000,
    currentValue: 2500,
    valuationDate: "2026-10-09",
    valuationSource: "goldapi",
    other: { type: "gold", quantityGrams: 31.103476 },
    isPrimaryResidence: false,
    liabilityIds: [],
};
let root: Root;
let container: HTMLDivElement;
beforeAll(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    Object.defineProperty(window, "matchMedia", {
        configurable: true,
        value: (query: string) => ({
            matches: false,
            media: query,
            addEventListener() {},
            removeEventListener() {},
        }),
    });
});
beforeEach(() => {
    vi.clearAllMocks();
    mocks.currency = "AUD";
    mocks.query.mockReturnValue({
        data: {
            currency: "AUD",
            prices: [
                {
                    type: "gold",
                    pricePerGram: 100,
                    priceDate: "2026-10-13",
                    observedAt: "2026-10-08T18:00:00.000Z",
                },
            ],
        },
        isLoading: false,
        isError: false,
        refetch: mocks.refetch,
    });
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
});
afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
});
function element<T extends HTMLElement>(selector: string): T {
    const node = document.querySelector<T>(selector);
    if (!node) throw new Error(`Missing ${selector}`);

    return node;
}
function formData() {
    return new FormData(element<HTMLFormElement>("form"));
}
async function selectType(type: string) {
    await act(async () =>
        element<HTMLButtonElement>('[role="combobox"]').click(),
    );
    const option = Array.from(
        document.querySelectorAll<HTMLElement>('[role="option"]'),
    ).find((node) => node.textContent === type);
    if (!option) throw new Error(`Missing option ${type}`);
    await act(async () => option.click());
}

describe("precious metal asset editor", () => {
    it.each(["AUD", "NZD", "USD"])(
        "keeps a new %s asset's currency while the default changes and its metal quote loads",
        async (currency) => {
            mocks.currency = currency;
            mocks.query.mockReturnValue({
                data: undefined,
                isLoading: true,
                isError: false,
            });
            await act(async () =>
                root.render(
                    <form>
                        <OtherAssetFields />
                    </form>,
                ),
            );
            expect(formData().get("currency")).toBe(currency);
            mocks.currency = currency === "AUD" ? "USD" : "AUD";
            await act(async () =>
                root.render(
                    <form>
                        <OtherAssetFields />
                    </form>,
                ),
            );
            expect(formData().get("currency")).toBe(currency);
            await selectType("Gold");
            expect(formData().get("currency")).toBe(currency);
            expect(
                element<HTMLInputElement>('[name="currency"]').readOnly,
            ).toBe(true);
            expect(mocks.query.mock.lastCall?.[0].queryKey).toEqual([
                "wealth",
                "metal-prices",
                currency,
            ]);
        },
    );

    it("uses an explicitly entered currency when a new ordinary asset becomes a metal", async () => {
        await act(async () =>
            root.render(
                <form>
                    <OtherAssetFields />
                </form>,
            ),
        );
        const currency = element<HTMLInputElement>('[name="currency"]');
        await act(async () => {
            currency.value = "NZD";
            currency.dispatchEvent(new Event("input", { bubbles: true }));
        });
        await selectType("Gold");
        expect(formData().get("currency")).toBe("NZD");
        expect(mocks.query.mock.lastCall?.[0].queryKey).toEqual([
            "wealth",
            "metal-prices",
            "NZD",
        ]);
    });

    it("rejects a foreign quote without relabelling a saved holding or its purchase value", async () => {
        mocks.currency = "USD";
        mocks.query.mockReturnValue({
            data: {
                currency: "USD",
                prices: [
                    {
                        type: "gold",
                        pricePerGram: 100,
                        priceDate: "2026-10-13",
                        observedAt: "2026-10-08T18:00:00.000Z",
                    },
                ],
            },
            isLoading: false,
            isError: false,
        });
        await act(async () =>
            root.render(
                <form>
                    <OtherAssetFields asset={asset} />
                </form>,
            ),
        );
        expect(formData().get("currency")).toBe("AUD");
        expect(fieldNumber(formData(), "currentValue")).toBe(2500);
        expect(fieldNumber(formData(), "purchaseValue")).toBe(2000);
        expect(formData().get("valuationDate")).toBe(asset.valuationDate);
        const fetchPrices = vi
            .spyOn(globalThis, "fetch")
            .mockResolvedValue(
                new Response(JSON.stringify({ currency: "AUD", prices: [] })),
            );
        const signal = new AbortController().signal;
        await mocks.query.mock.lastCall?.[0].queryFn({ signal });
        expect(fetchPrices).toHaveBeenCalledExactlyOnceWith(
            "/api/wealth/metals?currency=AUD",
            { signal, cache: "no-store" },
        );
        fetchPrices.mockRestore();
    });

    it("opens new finance fields with a working manual loan state", async () => {
        await act(async () =>
            root.render(
                <AssetDialog
                    kind="other"
                    liabilities={[]}
                    initiallyOpen
                    url={false}
                />,
            ),
        );
        const label = Array.from(document.querySelectorAll("label")).find(
            (node) => node.textContent === "How is it financed?",
        );
        if (!label) throw new Error("Missing finance label");
        await act(async () =>
            element<HTMLButtonElement>(`[id="${label.htmlFor}"]`).click(),
        );
        const option = Array.from(
            document.querySelectorAll<HTMLElement>('[role="option"]'),
        ).find((node) => node.textContent === "Create a loan now");
        if (!option) throw new Error("Missing create-loan option");
        await act(async () => option.click());
        expect(formData().get("balanceSource")).toBe("manual");
        expect(element<HTMLInputElement>('[name="loanName"]')).not.toBeNull();
        expect(element<HTMLInputElement>('[name="balance"]')).not.toBeNull();
    });
    it("submits the displayed cached estimate and metal details through the existing asset command", async () => {
        await act(async () =>
            root.render(
                <AssetDialog
                    kind="other"
                    asset={asset}
                    liabilities={[]}
                    initiallyOpen
                    url={false}
                />,
            ),
        );
        await act(async () =>
            element<HTMLFormElement>("form").dispatchEvent(
                new Event("submit", { bubbles: true, cancelable: true }),
            ),
        );
        expect(mocks.save).toHaveBeenCalledWith(
            expect.objectContaining({
                action: "asset.update",
                id: asset.id,
                asset: expect.objectContaining({
                    currentValue: 3110.35,
                    valuationDate: "2026-10-09",
                    currency: "AUD",
                    other: { type: "gold", quantityGrams: 31.103476 },
                }),
            }),
        );
    });
    it("round trips fractional grams and computes the estimate in the saved currency", async () => {
        mocks.currency = "NZD";
        await act(async () =>
            root.render(
                <form>
                    <OtherAssetFields asset={asset} />
                </form>,
            ),
        );
        expect(readAssetDetails(formData(), "other")).toEqual({
            other: { type: "gold", quantityGrams: 31.103476 },
        });
        expect(fieldNumber(formData(), "currentValue")).toBe(3110.35);
        expect(formData().get("currency")).toBe("AUD");
        expect(mocks.query.mock.lastCall?.[0].queryKey).toEqual([
            "wealth",
            "metal-prices",
            "AUD",
        ]);
        expect(element<HTMLInputElement>('[name="currency"]').readOnly).toBe(
            true,
        );
        expect(
            element<HTMLInputElement>('[name="currentValue"]').readOnly,
        ).toBe(true);
        expect(formData().get("valuationDate")).toBe("2026-10-09");
        expect(container.textContent).toContain("Price from 9 Oct 2026");
        expect(container.textContent).toContain(
            "excludes dealer fees and any collectible value",
        );
    });
    it("keeps ordinary assets manual and permits repeated choices of the same metal type", async () => {
        await act(async () =>
            root.render(
                <form>
                    <OtherAssetFields />
                </form>,
            ),
        );
        expect(mocks.query.mock.lastCall?.[0].enabled).toBe(false);
        expect(
            element<HTMLInputElement>('[name="currentValue"]').readOnly,
        ).toBe(false);
        expect(formData().get("quantityGrams")).toBeNull();
        await selectType("Gold");
        expect(mocks.query.mock.lastCall?.[0].enabled).toBe(true);
        expect(
            element<HTMLInputElement>('[name="quantityGrams"]').required,
        ).toBe(true);
        expect(formData().get("currentValue")).toBe("");
        await selectType("Other");
        expect(readAssetDetails(formData(), "other")).toEqual({
            other: { type: "other", quantityGrams: null },
        });
        await selectType("Gold");
        expect(formData().get("otherType")).toBe("gold");
    });
    it("offers a dated estimate when a metal quote is missing while retaining the instance currency", async () => {
        mocks.query.mockReturnValue({
            data: { currency: "AUD", prices: [] },
            isError: false,
            isLoading: false,
        });
        await act(async () =>
            root.render(
                <form>
                    <OtherAssetFields />
                </form>,
            ),
        );
        await selectType("Silver");
        expect(container.textContent).toContain(
            "A daily silver price is not available yet",
        );
        expect(
            element<HTMLInputElement>('[name="currentValue"]').readOnly,
        ).toBe(false);
        expect(formData().get("valuationDate")).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        expect(element<HTMLInputElement>('[name="currency"]').readOnly).toBe(
            true,
        );
    });
    it("retains the latest saved value and offers retry after a price read fails", async () => {
        mocks.query.mockReturnValue({
            data: undefined,
            isError: true,
            isLoading: false,
            refetch: mocks.refetch,
        });
        await act(async () =>
            root.render(
                <form>
                    <OtherAssetFields asset={asset} />
                </form>,
            ),
        );
        expect(fieldNumber(formData(), "currentValue")).toBe(2500);
        expect(container.textContent).not.toContain("Use Record value");
        const retry = Array.from(container.querySelectorAll("button")).find(
            (button) => button.textContent === "Retry loading prices",
        );
        await act(async () => retry?.click());
        expect(mocks.refetch).toHaveBeenCalledOnce();
    });
    it("rejects zero grams in the browser and keeps manual fields when switching to Other", async () => {
        await act(async () =>
            root.render(
                <form>
                    <OtherAssetFields
                        asset={{
                            ...asset,
                            other: { type: "gold", quantityGrams: 0 },
                        }}
                    />
                </form>,
            ),
        );
        expect(
            element<HTMLInputElement>('[name="quantityGrams"]').checkValidity(),
        ).toBe(false);
        await selectType("Other");
        expect(
            element<HTMLInputElement>('[name="currentValue"]').readOnly,
        ).toBe(false);
        expect(readAssetDetails(formData(), "other")).toEqual({
            other: { type: "other", quantityGrams: null },
        });
    });
    it("shows type, weight, price date, and only offers manual valuation for manual assets", async () => {
        await act(async () =>
            root.render(
                <AssetCard
                    asset={asset}
                    loans={[]}
                    actions={<ValueDialog asset={asset} />}
                />,
            ),
        );
        expect(container.textContent).toContain("Gold · 31.103476 g");
        expect(container.textContent).toContain("Estimated metal value");
        expect(container.textContent).toContain("Price from 9 Oct 2026");
        expect(
            container.querySelector('[aria-label="Update value for Gold bar"]'),
        ).toBeNull();
        await act(async () =>
            root.render(
                <ValueDialog asset={{ ...asset, valuationSource: "manual" }} />,
            ),
        );
        expect(
            container.querySelector('[aria-label="Update value for Gold bar"]'),
        ).not.toBeNull();
    });
    it("reports the age of the provider's observation", () => {
        expect(
            metalPriceDateLabel("2026-10-09", new Date("2026-10-12T18:00:00Z")),
        ).toBe("Price from 9 Oct 2026 · 4 days old");
        expect(
            metalPriceDateLabel("2026-10-13", new Date("2026-10-12T18:00:00Z")),
        ).toBe("Price from 13 Oct 2026");
    });
});
