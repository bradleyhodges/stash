import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, createRef } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { MerchantCorrection } from "@/app/components/wealth/transactions/fix-merchant-match/dialog";
import {
    type MerchantLogoDraft,
    MerchantLogoField,
    readMerchantLogo,
} from "@/app/components/wealth/transactions/fix-merchant-match/dialog/assets";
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

it.each([
    {
        scenario: "corrects a match without sharing an example",
        searchTerm: "Example Café",
        hasMatch: true,
    },
    {
        scenario: "offers to report a merchant when no results match",
        searchTerm: "Unlisted Café",
        hasMatch: false,
    },
    {
        scenario:
            "hides the missing merchant action when contributions are off",
        searchTerm: "Unlisted Café",
        hasMatch: false,
        sharingAvailable: false,
    },
])("$scenario", async ({ searchTerm, hasMatch, sharingAvailable = true }) => {
    const request = vi.fn(
        async (_url: string, init: RequestInit): Promise<Response> => {
            const command = JSON.parse(String(init.body));
            if (command.action === "preview")
                return Response.json({
                    sharingAvailable,
                    activeCorrection: null,
                    similarCount: 1,
                    reviewableTransactions: [],
                    example: sharingAvailable
                        ? {
                              token: EXAMPLE_TOKEN,
                              amountMinor: "-501",
                              currency: "AUD",
                              description: "EXAMPLE CAFE",
                              merchantName: null,
                          }
                        : null,
                });
            if (command.action === "search")
                return Response.json({
                    communityUnavailable: false,
                    merchants: hasMatch
                        ? [
                              {
                                  id: "example-cafe",
                                  source: "community",
                                  name: "Example Café",
                                  kind: "business",
                              },
                          ]
                        : [],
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
            )?.set?.call(search, searchTerm);
            search.dispatchEvent(new Event("input", { bubbles: true }));
        });
        await act(async () => button("Search").click());

        // Wait for the empty state so a pending search cannot satisfy the negative assertion
        if (!sharingAvailable) {
            await vi.waitFor(() =>
                expect(dialog.textContent).toContain("match your search"),
            );
            expect(dialog.textContent).not.toContain(
                "Contribute a new merchant",
            );
            return;
        }

        // The empty state renders the supplied button and opens the report step
        if (!hasMatch) {
            const reportButton = await vi.waitFor(() =>
                button("Contribute a new merchant"),
            );
            await act(async () => reportButton.click());
            expect(dialog.textContent).toContain("Add a missing merchant");
            return;
        }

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
            { action: "search", query: searchTerm },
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

it("encodes the selected logo file and clears the draft when it is removed", async () => {
    vi.stubGlobal(
        "URL",
        class extends URL {
            static createObjectURL = vi.fn(() => "blob:merchant-logo");
            static revokeObjectURL = vi.fn();
        },
    );
    const host = document.createElement("div");
    const root = createRoot(host);
    const onChange = vi.fn<(draft?: MerchantLogoDraft) => void>();
    const file = new File(["logo"], "logo.png", { type: "image/png" });

    try {
        await act(async () =>
            root.render(<MerchantLogoField onChange={onChange} />),
        );
        expect(host.textContent).toContain("JPEG, PNG or WebP up to 2 MB");
        const input = host.querySelector('input[type="file"]');
        if (!input) throw new Error("Missing logo file input");
        Object.defineProperty(input, "files", { value: [file] });
        await act(async () =>
            input.dispatchEvent(new Event("change", { bubbles: true })),
        );

        const draft = onChange.mock.lastCall?.[0];
        if (!draft) throw new Error("Missing logo draft");
        expect(draft.file).toBe(file);
        await expect(readMerchantLogo(draft)).resolves.toMatchObject({
            type: "image/png",
            base64: "bG9nbw==",
        });

        await act(async () =>
            root.render(
                <MerchantLogoField value={draft} onChange={onChange} />,
            ),
        );
        const remove = host.querySelector<HTMLButtonElement>(
            'button[aria-label="Remove image"]',
        );
        if (!remove) throw new Error("Missing logo remove button");
        await act(async () => remove.click());
        expect(onChange).toHaveBeenLastCalledWith(undefined);
    } finally {
        await act(async () => root.unmount());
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
