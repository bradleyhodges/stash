import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, createRef } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MerchantCorrection } from "@/app/components/wealth/transactions/fix-merchant-match/dialog";
import {
    type MerchantLogoDraft,
    MerchantLogoField,
    readMerchantLogo,
} from "@/app/components/wealth/transactions/fix-merchant-match/dialog/assets";
import { CsrfProvider } from "@/app/context/csrf-provider";
import type {
    MerchantContributionDelivery,
    MerchantCorrectionCommand,
    MerchantCorrectionPreview,
} from "../transactions/merchant-correction";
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

/** Open the actual wizard against a fresh query cache for each transaction. */
const openDialog = async (
    root: Root,
    client: QueryClient,
): Promise<Element> => {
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
    if (!dialog) throw new Error("The merchant dialog is missing");

    return dialog;
};

/** Dispatch a native input change through React before submitting a merchant search. */
const searchFor = async (dialog: Element, term: string): Promise<void> => {
    const search = dialog.querySelector("input");
    if (!search) throw new Error("The merchant search input is missing");

    await act(async () => {
        Object.getOwnPropertyDescriptor(
            HTMLInputElement.prototype,
            "value",
        )?.set?.call(search, term);
        search.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => button("Search").click());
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
        const dialog = await openDialog(root, client);
        await searchFor(dialog, searchTerm);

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

describe("merchant report drafts and contributions", () => {
    const automatic = {
        id: "txn_00000000000000000000000004",
        description: "Automatic match",
        version: "b".repeat(64),
        automatic: true,
        date: PAYMENT.date,
        currentMerchant: null,
        merchantName: null,
    };
    const manual = {
        ...automatic,
        id: "txn_00000000000000000000000005",
        description: "Manual match",
        version: "c".repeat(64),
        automatic: false,
    };
    const commands: MerchantCorrectionCommand[] = [];
    let delivery: MerchantContributionDelivery | null;
    let host: HTMLDivElement;
    let root: Root;
    let client: QueryClient;

    beforeEach(() => {
        commands.length = 0;
        delivery = null;
        host = document.createElement("div");
        document.body.append(host);
        root = createRoot(host);
        client = new QueryClient();
        vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
            const command: MerchantCorrectionCommand = JSON.parse(
                String(init.body),
            );
            commands.push(command);
            if (command.action === "preview")
                return Response.json({
                    activeCorrection: null,
                    latestContributionRequestId: delivery
                        ? "previous-report"
                        : null,
                    sharingAvailable: true,
                    similarCount: 1,
                    reviewableTransactions: [automatic, manual],
                    example: {
                        token: EXAMPLE_TOKEN,
                        amountMinor: "-501",
                        currency: "AUD",
                        description: PAYMENT.description,
                        merchantName: null,
                        previousMerchantId: null,
                    },
                });
            if (command.action === "search")
                return Response.json({
                    communityUnavailable: false,
                    merchants: [
                        {
                            source: "community",
                            id: "existing",
                            name: "Nearby café",
                            kind: "business",
                        },
                    ],
                });
            if (command.action === "status") return Response.json(delivery);

            return Response.json({
                correctionId: "local",
                requestId: "request",
                similarCount: 0,
                contributionQueued: false,
            });
        });
    });

    afterEach(async () => {
        await act(async () => root.unmount());
        client.clear();
        host.remove();
        vi.unstubAllGlobals();
    });

    /** Start a new report even when another merchant matches the search. */
    const startReport = async (): Promise<Element> => {
        const dialog = await openDialog(root, client);
        await searchFor(dialog, "New café");
        const report = await vi.waitFor(() =>
            button("Contribute a new merchant"),
        );
        expect(dialog.textContent).toContain("Nearby café");
        await act(async () => report.click());
        await vi.waitFor(() =>
            expect(dialog.textContent).toContain("Merchant type"),
        );

        return dialog;
    };

    it("restores the removable logo after review and hides it for an existing match", async () => {
        vi.stubGlobal(
            "URL",
            class extends URL {
                static createObjectURL = vi.fn(() => "blob:merchant-logo");
                static revokeObjectURL = vi.fn();
            },
        );
        const dialog = await startReport();
        const file = new File(["logo"], "logo.png", { type: "image/png" });
        const input = dialog.querySelector('input[type="file"]');
        if (!input) throw new Error("Missing logo file input");
        Object.defineProperty(input, "files", { value: [file] });
        await act(async () =>
            input.dispatchEvent(new Event("change", { bubbles: true })),
        );
        await act(async () => button("Review report").click());
        await vi.waitFor(() => expect(dialog.textContent).toContain(file.name));

        // A remounted uploader must reproduce the retained file, including its removal control
        await act(async () => button("Back").click());
        await vi.waitFor(() =>
            expect(
                dialog.querySelector('[aria-label="Remove image"]'),
            ).not.toBeNull(),
        );
        expect(
            dialog.querySelector('img[alt="logo.png"]')?.getAttribute("src"),
        ).toBe("blob:merchant-logo");
        await act(async () => button("Back").click());
        await vi.waitFor(() => button("Search"));
        await searchFor(dialog, "Nearby café");
        const match = await vi.waitFor(() => button("Nearby café"));
        await act(async () => match.click());
        await vi.waitFor(() =>
            expect(dialog.textContent).toContain("Bank merchant"),
        );

        expect(dialog.querySelector("img")).toBeNull();
        expect(dialog.textContent).not.toContain(file.name);
        expect(URL.revokeObjectURL).toHaveBeenCalledTimes(3);
    });

    it("submits only manually reviewed versions outside the bulk selection", async () => {
        const dialog = await startReport();
        await act(async () => button("Review report").click());
        await vi.waitFor(() =>
            expect(dialog.textContent).toContain(automatic.description),
        );
        const [consent, bulk, first, second] =
            dialog.querySelectorAll<HTMLElement>('[role="checkbox"]');
        for (const control of [consent, first, second, bulk])
            await act(async () => control.click());

        expect(dialog.textContent).not.toContain(automatic.description);
        expect(dialog.textContent).toContain(manual.description);
        await act(async () => button("Submit report and update").click());
        expect(
            commands.find((command) => command.action === "apply"),
        ).toMatchObject({
            applyToSimilar: true,
            reviewedTransactionIds: [manual.id],
            reviewedTransactionVersions: { [manual.id]: manual.version },
        });
    });

    it("requires another review if a selected transaction changes before submission", async () => {
        const dialog = await startReport();
        await act(async () => button("Review report").click());
        await vi.waitFor(() =>
            expect(dialog.textContent).toContain(manual.description),
        );
        const [consent, , , selected] =
            dialog.querySelectorAll<HTMLElement>('[role="checkbox"]');
        await act(async () => consent.click());
        await act(async () => selected.click());
        expect(selected.getAttribute("aria-checked")).toBe("true");

        // Simulate a refresh that keeps the same public transaction ID but changes its details
        await act(async () => {
            client.setQueriesData<MerchantCorrectionPreview>(
                { queryKey: ["merchant-correction-preview"] },
                (data) =>
                    data && {
                        ...data,
                        reviewableTransactions: [
                            automatic,
                            {
                                ...manual,
                                version: "d".repeat(64),
                                description: "Revised",
                            },
                        ],
                    },
            );
        });
        await vi.waitFor(() => expect(dialog.textContent).toContain("Revised"));
        expect(selected.getAttribute("aria-checked")).toBe("false");
        await act(async () => button("Submit report and update").click());
        expect(
            commands.find((command) => command.action === "apply"),
        ).toMatchObject({
            reviewedTransactionIds: [],
            reviewedTransactionVersions: {},
        });
    });

    it("retries a failed withdrawal when reopening after local undo", async () => {
        delivery = {
            state: "failed",
            operation: "withdraw",
            attempts: 5,
            errorCode: null,
            canWithdraw: true,
        };
        const dialog = await openDialog(root, client);
        const retry = await vi.waitFor(() => button("Retry withdrawal"));
        expect(dialog.textContent).not.toContain("Undo local change");

        await act(async () => retry.click());
        expect(commands).toContainEqual({
            action: "withdraw",
            requestId: "previous-report",
        });
    });

    it.each([
        {
            state: "failed",
            operation: "withdraw",
            text: "The withdrawal could not be delivered.",
        },
        {
            state: "sent",
            operation: "submit",
            text: "Contribution sent to Stash.",
        },
        {
            state: "failed",
            operation: "submit",
            text: "couldn’t confirm whether the contribution was received",
        },
    ] as const)(
        "keeps the $state $operation status without a withdrawal action when there is no receipt",
        async ({ state, operation, text }) => {
            delivery = {
                state,
                operation,
                attempts: 3,
                errorCode: "rejected_example",
                canWithdraw: false,
            };
            const dialog = await openDialog(root, client);
            await vi.waitFor(() => expect(dialog.textContent).toContain(text));
            expect(dialog.textContent).not.toContain("Retry withdrawal");
            expect(dialog.textContent).not.toContain(
                "Withdraw transaction example",
            );
        },
    );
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
