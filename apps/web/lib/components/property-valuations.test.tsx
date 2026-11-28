import { TimeZoneProvider } from "@repo/design-system/components/time";
import type { PropertyDetails, WealthCommand } from "@repo/shared/wealth/types";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, useEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { readAssetDetails } from "@/app/components/wealth/assets/detail-values";
import { PropertyAssetCard } from "@/app/components/wealth/assets/property-card";
import { PropertyAddressFields } from "@/app/components/wealth/assets/property-fields";
import { PropertyValuationStatus } from "@/app/components/wealth/assets/property-valuation-status";
import { useWealthCommand } from "@/lib/wealth/client";

const membership = vi.hoisted(() => ({
    confirmed: true,
    features: ["market_data"] as string[],
}));
vi.mock("@/lib/instance-services/entitlements", () => ({
    useInstanceEntitlements: () => ({
        data: membership,
        isPending: false,
        isError: false,
    }),
}));
vi.mock("@/app/context/csrf-provider", () => ({
    useCsrf: () => ({ csrfToken: "property-test-csrf" }),
}));
vi.mock("@/env", () => ({ env: {} }));

let root: Root;
let container: HTMLDivElement;
let cache: QueryClient;
const request = vi.fn();
const details: PropertyDetails = {
    countryCode: "AU",
    automaticValuation: false,
    addressLine1: "",
    addressLine2: null,
    addressCity: null,
    addressState: null,
    addressPostcode: null,
    moveInDate: null,
    moveOutDate: null,
    realestatePropertyId: null,
};
const suggestion = {
    id: "address-AU-123",
    address: "10 Example Street, Perth WA 0600",
    addressLine1: "10 Example Street",
    addressCity: "Perth",
    addressState: "WA",
    addressPostcode: "0600",
    countryCode: "AU",
};
const result = (suggestions = [suggestion]) =>
    Response.json({ apiVersion: "1", suggestions });

/** Mount the real property fields so native FormData remains the assertion boundary. */
const render = async (value?: PropertyDetails) => {
    await act(async () =>
        root.render(
            <QueryClientProvider client={cache}>
                <form>
                    <PropertyAddressFields value={value} />
                </form>
            </QueryClientProvider>,
        ),
    );
};
const input = (name: string) => {
    const node = container.querySelector<HTMLInputElement>(
        `input[name="${name}"]`,
    );
    if (!node) throw new Error(`Missing ${name}`);
    return node;
};
const data = () => {
    const form = container.querySelector("form");
    if (!form) throw new Error("Missing property form");
    return readAssetDetails(new FormData(form), "property").property;
};
const typeAddress = async (value: string) => {
    await act(async () => {
        Object.getOwnPropertyDescriptor(
            HTMLInputElement.prototype,
            "value",
        )?.set?.call(input("addressLine1"), value);
        input("addressLine1").dispatchEvent(
            new Event("input", { bubbles: true }),
        );
    });
};
const debounce = async () => {
    await act(async () => vi.advanceTimersByTimeAsync(350));
    await act(async () => vi.advanceTimersByTimeAsync(1));
};

beforeEach(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    vi.useFakeTimers();
    membership.confirmed = true;
    membership.features = ["market_data"];
    request.mockReset().mockResolvedValue(result());
    vi.stubGlobal("fetch", request);
    cache = new QueryClient();
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
});
afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    cache.clear();
    vi.useRealTimers();
    vi.unstubAllGlobals();
});

/** Give the test the wealth command from the most recent committed render. */
const WealthCommandProbe = ({
    onReady,
}: {
    onReady: (command: ReturnType<typeof useWealthCommand>) => void;
}) => {
    const command = useWealthCommand();
    useEffect(() => {
        onReady(command);
    }, [command, onReady]);

    return null;
};

it("keeps unknown countries unknown and gates address search by AU and confirmed capability", async () => {
    await render();
    expect(container.textContent).toContain("Country");
    expect(data()?.countryCode).toBeNull();
    await typeAddress("10 Example");
    await debounce();
    expect(request).not.toHaveBeenCalled();
    await render({ ...details, countryCode: "NZ" });
    expect(data()?.countryCode).toBe("NZ");
    expect(input("addressLine1").getAttribute("role")).not.toBe("combobox");
});

it("debounces AU searches and uses keyboard selection to populate only writable details", async () => {
    await render(details);
    await typeAddress("10");
    await debounce();
    expect(request).not.toHaveBeenCalled();
    await typeAddress("10 Example");
    expect(request).not.toHaveBeenCalled();
    await debounce();
    expect(request.mock.calls[0]?.[0]).toBe(
        "/_core/properties/search?query=10%20Example",
    );
    await act(async () => {
        input("addressLine1").dispatchEvent(
            new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }),
        );
    });
    await act(async () => {
        input("addressLine1").dispatchEvent(
            new KeyboardEvent("keydown", {
                key: "Enter",
                bubbles: true,
                cancelable: true,
            }),
        );
    });
    expect(data()).toMatchObject({
        countryCode: "AU",
        realestatePropertyId: "address-AU-123",
        addressCity: "Perth",
        addressPostcode: "0600",
        automaticValuation: true,
    });
    expect(data()).not.toHaveProperty("valuationSync");
    expect(container.textContent).toContain("realestate.com.au");
    expect(container.textContent).toContain("midpoint");
});

it.each(["ArrowDown", "ArrowUp"])(
    "reopens dismissed results with %s and selects without submitting the manual form",
    async (openingKey) => {
        const last = {
            ...suggestion,
            id: "address-AU-456",
            address: "20 Example Street, Perth WA 0600",
            addressLine1: "20 Example Street",
        };
        request.mockImplementation(async () => result([suggestion, last]));
        await render(details);
        await act(async () => input("addressLine1").focus());
        await typeAddress("Example");
        await debounce();
        const press = async (key: string) => {
            const event = new KeyboardEvent("keydown", {
                key,
                bubbles: true,
                cancelable: true,
            });
            await act(async () => input("addressLine1").dispatchEvent(event));
            return event;
        };
        await press("ArrowDown");
        const outside = vi.fn();
        document.addEventListener("keydown", outside);
        try {
            expect((await press("Escape")).defaultPrevented).toBe(true);
            expect(outside).not.toHaveBeenCalled();
            expect(container.querySelector('[role="listbox"]')).toBeNull();
            await press(openingKey);
            const expected = openingKey === "ArrowDown" ? suggestion : last;
            expect(input("addressLine1").getAttribute("aria-expanded")).toBe(
                "true",
            );
            expect(
                container.querySelector('[role="option"][aria-selected="true"]')
                    ?.textContent,
            ).toBe(expected.address);
            expect(document.activeElement).toBe(input("addressLine1"));
            expect((await press("Tab")).defaultPrevented).toBe(false);
            expect(container.querySelector('[role="listbox"]')).toBeNull();
            await press(openingKey);
            expect((await press("Enter")).defaultPrevented).toBe(true);
            expect(data()?.realestatePropertyId).toBe(expected.id);
        } finally {
            document.removeEventListener("keydown", outside);
        }
    },
);

it("retains an existing explicit opt-out when selecting another suggestion and invalidates manual edits", async () => {
    await render({
        ...details,
        addressLine1: "Old address",
        realestatePropertyId: "saved-reference",
        automaticValuation: false,
    });
    await typeAddress("10 Example");
    await debounce();
    const option =
        container.querySelector<HTMLButtonElement>('[role="option"]');
    expect(option).not.toBeNull();
    await act(async () => option?.click());
    expect(data()?.automaticValuation).toBe(false);
    expect(data()?.realestatePropertyId).toBe("address-AU-123");
    await typeAddress("11 Manual Street");
    expect(data()?.realestatePropertyId).toBeNull();
    expect(data()?.automaticValuation).toBe(false);
});

it("ignores a late reply after a newer search and aborts its signal", async () => {
    let reply: ((response: Response) => void) | undefined;
    request.mockImplementationOnce(
        () =>
            new Promise<Response>((resolve) => {
                reply = resolve;
            }),
    );
    await render(details);
    await typeAddress("Old street");
    await debounce();
    const signal = request.mock.calls[0]?.[1]?.signal as AbortSignal;
    await typeAddress("New street");
    expect(signal.aborted).toBe(true);
    await debounce();
    await act(async () =>
        reply?.(result([{ ...suggestion, address: "Stale result" }])),
    );
    expect(container.textContent).not.toContain("Stale result");
    expect(container.textContent).toContain(suggestion.address);
});

it.each([
    [
        "empty",
        { apiVersion: "1", suggestions: [] },
        200,
        "No matching addresses",
    ],
    [
        "malformed",
        { apiVersion: "1", suggestions: [{ id: "invalid" }] },
        200,
        "Address search is unavailable",
    ],
    [
        "unavailable",
        { error: "internal provider details" },
        503,
        "Address search is unavailable",
    ],
])(
    "handles %s search responses without blocking manual entry",
    async (_label, body, status, message) => {
        request.mockImplementation(async () =>
            Response.json(body, { status: Number(status) }),
        );
        await render(details);
        await typeAddress("10 Example");
        await debounce();
        expect(container.textContent).toContain(message);
        expect(container.textContent).not.toContain(
            "internal provider details",
        );
        expect(input("addressLine1").disabled).toBe(false);
        expect(data()?.automaticValuation).toBe(false);
    },
);

it("requires the market-data capability even when membership is confirmed", async () => {
    membership.features = [];
    await render(details);
    await typeAddress("10 Example");
    await debounce();
    expect(request).not.toHaveBeenCalled();
    expect(container.textContent).toContain("Pro subscription");
});

it("does not reopen street suggestions when a different address field invalidates a link", async () => {
    await render({
        ...details,
        addressLine1: "10 Example Street",
        addressCity: "Perth",
        realestatePropertyId: "saved-reference",
        automaticValuation: true,
    });
    await act(async () => {
        input("addressCity").focus();
        Object.getOwnPropertyDescriptor(
            HTMLInputElement.prototype,
            "value",
        )?.set?.call(input("addressCity"), "Albany");
        input("addressCity").dispatchEvent(
            new Event("input", { bubbles: true }),
        );
    });
    await debounce();
    expect(data()?.realestatePropertyId).toBeNull();
    expect(data()?.automaticValuation).toBe(false);
    expect(container.querySelector('[role="listbox"]')).toBeNull();
});

it("retains long manual addresses without sending searches beyond the hosted query bound", async () => {
    await render(details);
    const address = "A".repeat(161);
    await typeAddress(address);
    await debounce();
    expect(request).not.toHaveBeenCalled();
    expect(input("addressLine1").value).toBe(address);
    expect(input("addressLine1").maxLength).toBe(240);
    expect(container.textContent).toContain("160 characters");
});

it("clears a selected link and automation when country changes", async () => {
    await render({
        ...details,
        realestatePropertyId: "saved-reference",
        automaticValuation: true,
    });
    const countryControl =
        container.querySelector<HTMLButtonElement>('[role="combobox"]');
    await act(async () => countryControl?.click());
    const option = Array.from(
        document.querySelectorAll<HTMLElement>('[role="option"]'),
    ).find((node) => node.textContent === "New Zealand");
    expect(option).toBeDefined();
    await act(async () => option?.click());
    expect(data()?.countryCode).toBe("NZ");
    expect(data()?.realestatePropertyId).toBeNull();
    expect(data()?.automaticValuation).toBe(false);
});

it("lets an inactive subscriber disable an existing link while keeping manual fields editable", async () => {
    membership.confirmed = false;
    await render({
        ...details,
        addressLine1: "10 Example Street",
        realestatePropertyId: "saved-reference",
        automaticValuation: true,
    });
    const checkbox =
        container.querySelector<HTMLButtonElement>('[role="checkbox"]');
    expect(checkbox?.getAttribute("aria-disabled")).not.toBe("true");
    await act(async () => checkbox?.click());
    expect(data()?.automaticValuation).toBe(false);
    expect(checkbox?.hasAttribute("data-disabled")).toBe(true);
    expect(input("addressLine1").disabled).toBe(false);
    expect(container.textContent).toContain("Pro subscription");
    await typeAddress("Manual address");
    await debounce();
    expect(request).not.toHaveBeenCalled();
});

it("routes only property create/update through the protected command endpoint with CSRF and cache invalidation", async () => {
    let save: ReturnType<typeof useWealthCommand> | undefined;
    await act(async () =>
        root.render(
            <QueryClientProvider client={cache}>
                <WealthCommandProbe
                    onReady={(command) => {
                        save = command;
                    }}
                />
            </QueryClientProvider>,
        ),
    );
    request.mockImplementation(async () =>
        Response.json({ success: true, id: "saved-property" }),
    );
    cache.setQueryData(["wealth", 1], { assets: [] });
    const command: WealthCommand = {
        action: "asset.create",
        requestId: "11111111-1111-4111-8111-111111111111",
        finance: { mode: "outright" },
        asset: {
            kind: "property",
            name: "Home",
            currency: "AUD",
            purchaseValue: 1,
            currentValue: 1,
            valuationDate: null,
            isPrimaryResidence: true,
        },
    };
    await act(async () => {
        await save?.(command);
    });
    expect(request.mock.calls[0]?.[0]).toBe("/_core/properties/command");
    expect(request.mock.calls[0]?.[1]?.headers).toMatchObject({
        "x-portal-csrf-token": "property-test-csrf",
    });
    expect(JSON.parse(request.mock.calls[0]?.[1]?.body)).toEqual(command);
    expect(cache.getQueryState(["wealth", 1])?.isInvalidated).toBe(true);
    await act(async () => {
        await save?.({
            action: "asset.update",
            requestId: command.requestId,
            id: "home",
            asset: command.asset,
            liabilityIds: [],
        });
    });
    expect(request.mock.calls[1]?.[0]).toBe("/_core/properties/command");
    await act(async () => {
        await save?.({
            ...command,
            asset: { ...command.asset, kind: "vehicle" },
        });
    });
    expect(request.mock.calls[2]?.[0]).toBe("/api/wealth");
    await act(async () => {
        await save?.({
            action: "asset.value",
            requestId: command.requestId,
            id: "home",
            kind: "property",
            value: 2,
            date: "2026-11-05",
        });
    });
    expect(request.mock.calls[3]?.[0]).toBe("/api/wealth");
});

it("shows saved AUD source figures, confidence and a safe failed-conversion status beside the property's own value", async () => {
    await act(async () =>
        root.render(
            <QueryClientProvider client={cache}>
                <PropertyAssetCard
                    loans={[]}
                    asset={{
                        id: "property_01M4QMYT73B7FANB0FQAXJ2601",
                        kind: "property",
                        name: "Home",
                        currency: "NZD",
                        purchaseValue: 500000,
                        currentValue: 600000,
                        valuationDate: "2026-11-01",
                        isPrimaryResidence: true,
                        liabilityIds: [],
                        property: {
                            ...details,
                            realestatePropertyId: "address-AU-123",
                            automaticValuation: true,
                            valuationSync: {
                                lastCheckedAt: "2026-11-05T01:00:00Z",
                                nextCheckAt: "2026-11-05T07:00:00Z",
                                lastErrorCode: "fx_unavailable",
                                estimate: {
                                    apiVersion: "1",
                                    addressId: "address-AU-123",
                                    currency: "AUD",
                                    lastUpdated: "2026-11-04",
                                    lowRangeValue: 700000,
                                    midRangeValue: 800000,
                                    highRangeValue: 900000,
                                    confidenceLevel: "medium",
                                    checkedAt: "2026-11-05T01:00:00Z",
                                },
                            },
                        },
                    }}
                />
            </QueryClientProvider>,
        ),
    );
    expect(container.textContent).toContain("realestate.com.au");
    expect(container.textContent).toContain("AUD");
    expect(container.textContent).toContain("Medium confidence");
    expect(container.textContent).toContain("exchange rate");
    expect(container.textContent).not.toContain("fx_unavailable");
    expect(container.textContent).toContain("600,000");
    expect(container.textContent).toContain("Property value is in NZD");
});

it.each([
    ["invalid_credentials", "paused until Pro access is restored"],
    ["invalid_license", "paused until Pro access is restored"],
    ["license_revoked", "paused until Pro access is restored"],
    ["not_activated", "paused until Pro access is restored"],
    ["rate_limited", "The valuation service is limiting requests"],
    [
        "provider_rate_limited",
        "Realestate.com.au is limiting valuation requests",
    ],
])(
    "explains %s and displays distinct local times for same-day checks",
    async (lastErrorCode, message) => {
        await act(async () =>
            root.render(
                <TimeZoneProvider accountZone="Australia/Perth">
                    <PropertyValuationStatus
                        asset={{
                            id: "home",
                            kind: "property",
                            name: "Home",
                            currency: "AUD",
                            purchaseValue: 1,
                            currentValue: 1,
                            valuationDate: null,
                            isPrimaryResidence: true,
                            liabilityIds: [],
                            property: {
                                ...details,
                                realestatePropertyId: "linked",
                                automaticValuation: true,
                                valuationSync: {
                                    lastCheckedAt: "2026-11-20T09:49:51.376Z",
                                    nextCheckAt: "2026-11-20T10:49:51.370Z",
                                    estimate: null,
                                    lastErrorCode,
                                },
                            },
                        }}
                    />
                </TimeZoneProvider>,
            ),
        );
        expect(container.textContent).toContain(message);
        expect(container.textContent).not.toContain(lastErrorCode);
        const [lastCheck, nextCheck] = container.querySelectorAll("time");
        expect(lastCheck?.dateTime).toBe("2026-11-20T09:49:51.376Z");
        expect(nextCheck?.dateTime).toBe("2026-11-20T10:49:51.370Z");
        expect(lastCheck?.textContent).toMatch(/(17|5):49/);
        expect(nextCheck?.textContent).toMatch(/(18|6):49/);
        expect(container.textContent).toContain("Retry from");
    },
);
