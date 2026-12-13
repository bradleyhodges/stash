import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";

import { BusinessLogo } from "../../app/components/wealth/shared/business-logo";
import { MerchantLogo } from "../../app/components/wealth/transactions/table/merchant/logo";
import type { Transaction } from "../transactions/types";

vi.mock("@/app/context/instance-config", () => ({
    useInstanceIdentity: () => ({
        currency: "AUD",
        brandfetchClientId: "test-client",
        instanceName: "Stash",
    }),
}));
let root: Root, container: HTMLDivElement;
beforeAll(() => Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true }));
beforeEach(() => {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
});
afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
});
function image() {
    const img = container.querySelector("img");
    if (!img) throw new Error("Missing logo image");

    return img;
}
async function fail() {
    await act(async () => image().dispatchEvent(new Event("error")));
}

it("tries cached artwork before website providers and retains an honest fallback on failure", async () => {
    await act(async () =>
        root.render(
            <BusinessLogo sources={["/cached-logo"]} domain="example.com" />,
        ),
    );
    expect(new URL(image().src).pathname).toBe("/cached-logo");
    await fail();
    expect(new URL(image().src).pathname).toBe("/_core/logos");
    expect(new URL(image().src).searchParams.get("domain")).toBe("example.com");
    await fail();
    expect(image().src).toContain("cdn.brandfetch.io/domain/example.com/");
    await fail();
    expect(image().src).toBe("https://icon.horse/icon/example.com");
    await fail();
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("svg")).not.toBeNull();
    await act(async () =>
        root.render(
            <BusinessLogo sources={["/new-logo"]} domain="other.example" />,
        ),
    );
    expect(new URL(image().src).pathname).toBe("/new-logo");
});

it("keeps the cached merchant logo when a linked bill presentation has no logo", async () => {
    const transaction = {
        merchantId: "merchant_01ARZ3NDEKTSV4RRFFQ69G5FAV",
        merchant: "Store",
        presentation: {
            kind: "bill",
            label: "Payment for groceries",
            logo: null,
        },
    } as Transaction;
    await act(async () =>
        root.render(<MerchantLogo transaction={transaction} />),
    );
    expect(new URL(image().src).pathname).toBe(
        "/api/merchants/merchant_01ARZ3NDEKTSV4RRFFQ69G5FAV/logo",
    );
});

it("checks shared artwork before an external source without forwarding its URL", async () => {
    await act(async () =>
        root.render(
            <BusinessLogo
                sources={["https://provider.example/private-logo?key=secret"]}
                domain="example.com"
            />,
        ),
    );
    expect(new URL(image().src).pathname).toBe("/_core/logos");
    expect(new URL(image().src).search).toBe("?domain=example.com");
    await fail();
    expect(image().src).toBe(
        "https://provider.example/private-logo?key=secret",
    );
});

it("uses the employer's website when salary has no cached employer or merchant artwork", async () => {
    const transaction = {
        merchantId: "merchant_01ARZ3NDEKTSV4RRFFQ69G5FAV",
        merchant: "",
        presentation: {
            kind: "salary",
            label: "Salary from Employer",
            logo: "/api/employers/employer/logo",
            logoDomain: "example.com",
        },
    } as Transaction;
    await act(async () =>
        root.render(<MerchantLogo transaction={transaction} />),
    );
    expect(new URL(image().src).pathname).toBe("/api/employers/employer/logo");
    await fail();
    expect(new URL(image().src).pathname).toBe("/_core/logos");
    await fail();
    expect(image().src).toContain("cdn.brandfetch.io/domain/example.com/");
});
