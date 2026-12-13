import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, createRef } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { MerchantCorrection } from "@/app/components/wealth/transactions/merchant-correction";
import { CsrfProvider } from "@/app/context/csrf-provider";
import type { Transaction } from "../transactions/types";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const EXAMPLE_TOKEN = "a".repeat(64);
const PAYMENT: Transaction = {
    id: "txn_00000000000000000000000003",
    connectionId: "connection_00000000000000000000000001",
    accountId: "account_00000000000000000000000002",
    accountName: "Everyday",
    merchantId: null,
    merchant: "",
    description: "EXAMPLE CAFE BANK REFERENCE",
    date: "2026-12-01",
    amount: -5.01,
    currency: "AUD",
    status: "posted",
    category: "Groceries",
    categoryColour: null,
    categoryIcon: null,
    note: "",
    isTransfer: false,
    categorisedBy: "bank",
};

it("searches with typed text and keeps example sharing off when correcting one transaction", async () => {
    const request = vi.fn(
        async (_url: string, init: RequestInit): Promise<Response> => {
            const command = JSON.parse(String(init.body));
            if (command.action === "preview")
                return Response.json({
                    sharingAvailable: true,
                    activeCorrection: null,
                    similarCount: 1,
                    reviewableTransactions: [],
                    example: {
                        token: EXAMPLE_TOKEN,
                        amountMinor: "-501",
                        currency: "AUD",
                        description: "EXAMPLE CAFE",
                        merchantName: null,
                    },
                });
            if (command.action === "search")
                return Response.json({
                    communityUnavailable: false,
                    merchants: [
                        {
                            id: "example-cafe",
                            source: "community",
                            name: "Example Café",
                            kind: "business",
                        },
                    ],
                });

            return Response.json({
                correctionId: "correction",
                requestId: "request",
                similarCount: 0,
                contributionQueued: false,
            });
        },
    );
    vi.stubGlobal("fetch", request);
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    const client = new QueryClient();

    try {
        await act(async () =>
            root.render(
                <QueryClientProvider client={client}>
                    <CsrfProvider csrfToken={"1".repeat(128)}>
                        <MerchantCorrection
                            transaction={PAYMENT}
                            finalFocus={createRef<HTMLButtonElement>()}
                            onClose={vi.fn()}
                        />
                    </CsrfProvider>
                </QueryClientProvider>,
            ),
        );
        const dialog = document.querySelector('[role="dialog"]');
        const search = dialog?.querySelector("input");
        if (!dialog || !search)
            throw new Error("The merchant search input is missing");

        await act(async () => {
            Object.getOwnPropertyDescriptor(
                HTMLInputElement.prototype,
                "value",
            )?.set?.call(search, "Example Café");
            search.dispatchEvent(new Event("input", { bubbles: true }));
        });
        await act(async () => button("Search").click());
        await vi.waitFor(() =>
            expect(button("Example Café").textContent).toContain("Business"),
        );
        await act(async () => button("Example Café").click());
        await vi.waitFor(() =>
            expect(dialog.textContent).toContain("Bank merchant"),
        );
        const consent = dialog.querySelector('[role="checkbox"]');
        expect(consent?.getAttribute("aria-checked")).toBe("false");
        await act(async () => button("Update this transaction").click());

        await vi.waitFor(() =>
            expect(dialog.textContent).toContain(
                "This transaction was updated.",
            ),
        );
        const payloads = request.mock.calls.map(([, init]) =>
            JSON.parse(String(init.body)),
        );
        expect(payloads.filter(({ action }) => action === "search")).toEqual([
            { action: "search", query: "Example Café" },
        ]);
        expect(payloads.find(({ action }) => action === "apply")).toEqual(
            expect.objectContaining({
                target: { source: "community", id: "example-cafe" },
                applyToSimilar: false,
            }),
        );
        expect(
            payloads.find(({ action }) => action === "apply"),
        ).not.toHaveProperty("consent");
    } finally {
        await act(async () => root.unmount());
        client.clear();
        host.remove();
        vi.unstubAllGlobals();
    }
});

/** Finds the wizard action by its leading visible label. */
const button = (label: string): HTMLButtonElement => {
    const found = Array.from(document.querySelectorAll("button")).find(
        (button) => button.textContent?.trim().startsWith(label),
    );
    if (!found) throw new Error(`Missing action ${label}`);

    return found;
};
