import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";

import { TransactionTitle } from "../../app/components/wealth/transactions/table/merchant/title";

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
it("links only the source name and retains the exact bank description on hover", async () => {
    const description = "  ANZ M-BANKING FUNDS TFER TRANSFER 179257  ";
    await act(async () =>
        root.render(
            <TransactionTitle
                fallback="Clean description"
                transaction={{
                    description,
                    merchant: "",
                    presentation: {
                        label: "Transfer from Savings",
                        kind: "transfer",
                        logo: null,
                        link: {
                            prefix: "Transfer from",
                            name: "Savings",
                            href: "/accounts#account-saver",
                            type: "account",
                            logo: "https://bankwest.com.au/logo.png",
                        },
                    },
                }}
            />,
        ),
    );
    expect(container.textContent).toBe("Transfer from Savings");
    const link = container.querySelector("a");
    expect(link?.textContent).toBe("Savings");
    expect(link?.getAttribute("href")).toBe("/accounts#account-saver");
    expect(link?.parentElement?.title).toBe(description);
    expect(link?.querySelector("img")?.getAttribute("src")).toContain(
        "/_core/logos?domain=bankwest.com.au",
    );
});
it("keeps unknown transfers and ordinary merchants as plain text", async () => {
    for (const transaction of [
        {
            description: "RAW",
            merchant: "",
            presentation: {
                label: "Transfer received",
                kind: "transfer" as const,
                logo: null,
            },
        },
        { description: "RAW", merchant: "Store" },
    ]) {
        await act(async () =>
            root.render(
                <TransactionTitle
                    transaction={transaction}
                    fallback="Clean description"
                />,
            ),
        );
        expect(container.querySelector("a")).toBeNull();
        expect(container.textContent).toBe(
            transaction.presentation?.label ?? transaction.merchant,
        );
    }
});

vi.mock("@/app/context/instance-config", () => ({
    useInstanceIdentity: () => ({
        currency: "AUD",
        brandfetchClientId: "test-client-id",
        instanceName: "Stash",
    }),
}));
