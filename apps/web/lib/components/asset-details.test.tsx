import type {
    PropertyDetails,
    VehicleDetails,
} from "@repo/shared/wealth/types";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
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

import { readAssetDetails } from "../../app/components/wealth/assets/detail-values";
import { assetIdentity } from "../../app/components/wealth/assets/identity";
import {
    PropertyAdditionalFields,
    PropertyAddressFields,
} from "../../app/components/wealth/assets/property-fields";
import {
    VehicleAdditionalFields,
    VehicleIdentityFields,
} from "../../app/components/wealth/assets/vehicle-fields";
import { EntryDialog } from "../../app/components/wealth/forms/entry-dialog";

vi.mock("@repo/design-system/fonts", () => ({
    font: { inter: { className: "font-inter" } },
}));
vi.mock("@/lib/instance-services/entitlements", () => ({
    useInstanceEntitlements: () => ({
        data: { confirmed: false, features: [] },
        isPending: false,
    }),
}));
const vehicle: VehicleDetails = {
    image: null,
    make: "Kia",
    model: "Cerato GT",
    modelYear: 2024,
    buildYear: 2023,
    colour: "Blue",
    vin: "KNA12345678901234",
    registrationNumber: "1ABC123",
    registrationState: "WA",
    garagingState: "WA",
    averageAnnualKms: 15000,
    addedValueAccessories: 0,
    condition: 8,
    registrationBudgetId: "registration",
    insuranceBudgetId: null,
    servicingBudgetId: null,
};
const property: PropertyDetails = {
    addressLine1: "10 Example Street",
    addressLine2: "Unit 4",
    addressCity: "Perth",
    addressState: "WA",
    addressPostcode: "0600",
    moveInDate: "2020-12-21",
    moveOutDate: null,
    realestatePropertyId: "12345",
};
let root: Root, container: HTMLDivElement;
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
        value: (query: string) => ({
            matches: false,
            media: query,
            addEventListener() {},
            removeEventListener() {},
        }),
    });
});
beforeEach(() => {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
});
afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
});
function form() {
    return element<HTMLFormElement>("form");
}
function element<T extends HTMLElement>(selector: string): T {
    const node = document.querySelector<T>(selector);
    if (!node) throw new Error(`Missing ${selector}`);

    return node;
}

describe("asset detail forms", () => {
    it("loads existing vehicle details and submits collapsed fields without losing zero", async () => {
        await act(async () =>
            root.render(
                <form>
                    <VehicleIdentityFields value={vehicle} />
                    <VehicleAdditionalFields value={vehicle} />
                    <input
                        name="registrationBudgetId"
                        defaultValue="registration"
                    />
                    <input name="insuranceBudgetId" defaultValue="" />
                    <input name="servicingBudgetId" defaultValue="" />
                </form>,
            ),
        );
        expect(
            document
                .querySelector('[data-slot="collapsible-trigger"]')
                ?.getAttribute("aria-expanded"),
        ).toBe("false");
        expect(readAssetDetails(new FormData(form()), "vehicle")).toEqual({
            vehicle: { ...vehicle, image: undefined },
        });
        const model = element<HTMLInputElement>('[name="model"]');
        expect(
            document.querySelector(`label[for="${model.id}"]`)?.textContent,
        ).toBe("Model / variantOptional");
        model.value = "Cerato Sport";
        element<HTMLInputElement>('[name="vin"]').value = "";
        const result = readAssetDetails(
            new FormData(form()),
            "vehicle",
        ).vehicle;
        expect(result?.model).toBe("Cerato Sport");
        expect(result?.vin).toBeNull();
        expect(result?.condition).toBe(8);
    });
    it("omits unloaded budget fields so existing links survive a failed options request", async () => {
        await act(async () =>
            root.render(
                <form>
                    <VehicleIdentityFields />
                    <VehicleAdditionalFields />
                </form>,
            ),
        );
        const data = readAssetDetails(new FormData(form()), "vehicle").vehicle;
        expect(data).not.toHaveProperty("registrationBudgetId");
        expect(data?.modelYear).toBeNull();
        expect(data?.addedValueAccessories).toBeNull();
        expect(new FormData(form()).get("condition")).toBe("");
        await act(async () =>
            element<HTMLButtonElement>(
                '[data-slot="collapsible-trigger"]',
            ).click(),
        );
        const label = Array.from(document.querySelectorAll("label")).find(
            (node) => node.textContent === "Condition",
        );
        if (!label?.htmlFor) throw new Error("Condition label missing");
        await act(async () =>
            element<HTMLButtonElement>(`[id="${label.htmlFor}"]`).click(),
        );
        expect(document.querySelectorAll('[role="option"]')).toHaveLength(11);
    });
    it("round trips property addresses and dates, including a postcode starting with zero", async () => {
        const queryClient = new QueryClient();
        await act(async () =>
            root.render(
                <QueryClientProvider client={queryClient}>
                    <form>
                        <PropertyAddressFields value={property} />
                        <PropertyAdditionalFields value={property} />
                    </form>
                </QueryClientProvider>,
            ),
        );
        expect(readAssetDetails(new FormData(form()), "property")).toEqual({
            property: {
                ...property,
                countryCode: null,
                automaticValuation: false,
            },
        });
        expect(readAssetDetails(new FormData(form()), "other")).toEqual({});
    });
    it("shows identifying details in the list without exposing the VIN", () => {
        const common = {
            id: "v",
            name: "Daily driver",
            currency: "AUD",
            purchaseValue: 1,
            currentValue: 1,
            valuationDate: null,
            isPrimaryResidence: false,
            liabilityIds: [],
        };
        expect(assetIdentity({ ...common, kind: "vehicle", vehicle })).toBe(
            "2024 Kia Cerato GT · 1ABC123 WA",
        );
        expect(assetIdentity({ ...common, kind: "property", property })).toBe(
            "10 Example Street, Unit 4, Perth, WA 0600",
        );
    });
    it("announces pending saves and keeps entered values when saving fails", async () => {
        let reject: (error: Error) => void = () => {};
        const save = vi.fn(
            () =>
                new Promise<void>((_, fail) => {
                    reject = fail;
                }),
        );
        await act(async () =>
            root.render(
                <EntryDialog
                    title="Add vehicle"
                    description="Vehicle details"
                    onSubmit={save}
                >
                    <VehicleIdentityFields value={vehicle} />
                </EntryDialog>,
            ),
        );
        await act(async () =>
            element<HTMLButtonElement>('[data-slot="dialog-trigger"]').click(),
        );
        await act(async () =>
            form().dispatchEvent(
                new Event("submit", { bubbles: true, cancelable: true }),
            ),
        );
        expect(form().getAttribute("aria-busy")).toBe("true");
        expect(
            document.querySelector('button[type="submit"]')?.textContent,
        ).toContain("Saving…");
        await act(async () => reject(new Error("Please try again")));
        expect(document.querySelector('[role="alert"]')?.textContent).toBe(
            "Please try again",
        );
        expect(new FormData(form()).get("make")).toBe("Kia");
        expect(form().getAttribute("aria-busy")).toBe("false");
    });
});
