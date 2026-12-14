import { NextRequest } from "next/server";
import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mocked = vi.hoisted(() => ({
    user: vi.fn(),
    sharing: vi.fn(),
    place: vi.fn(),
    preview: vi.fn(),
    replay: vi.fn(),
    local: vi.fn(),
    save: vi.fn(),
    enqueue: vi.fn(),
    lookup: vi.fn(),
    search: vi.fn(),
    stored: vi.fn(),
    status: vi.fn(),
    saveLogo: vi.fn(),
}));

vi.mock("@/lib/wealth/server", () => ({
    requireWealthUser: mocked.user,
    reportWealthFailure: vi.fn(),
}));
vi.mock("@repo/database/instance-config", () => ({
    readMerchantContributionsEnabled: mocked.sharing,
    getInstanceConfig: vi.fn(async () => ({
        instance_url: "https://stash.example",
    })),
}));
vi.mock("@repo/database/merchants/corrections", () => ({
    previewMerchantCorrection: mocked.preview,
    readMerchantCorrectionRequest: mocked.replay,
    saveMerchantCorrection: mocked.save,
    saveMerchantCorrectionLogo: mocked.saveLogo,
    readLocalMerchantCorrection: mocked.stored,
    searchLocalMerchantCorrections: mocked.local,
    undoMerchantCorrection: vi.fn(async () => undefined),
}));
vi.mock("@repo/database/merchants/catalogue", () => ({
    searchLocalMerchantCatalogue: mocked.lookup,
}));
vi.mock("@repo/database/merchants/contributions", () => ({
    enqueueMerchantContribution: mocked.enqueue,
    searchMerchantContributions: mocked.search,
    readMerchantContributionStatus: mocked.status,
    geocodeMerchantContribution: mocked.place,
    cancelMerchantContribution: vi.fn(),
    withdrawMerchantContribution: vi.fn(),
}));

import { POST } from "@/app/api/transactions/merchant-correction/route";
import { CSRF_COOKIE_NAME, PORTAL_CSRF_HEADER } from "@/lib/auth/csrf-token";

const USER = "owner-test";
const REQUEST_ID = "45f3aed4-3698-4479-80f8-6acf247309a7";
const CORRECTION_ID = "704c4aac-ffa1-4af3-a1b9-ba9ce0566f2e";
const MERCHANT_ID = "00000000000000000000000003";
const IDENTITY = {
    connectionId: "connection_00000000000000000000000001",
    accountId: "account_00000000000000000000000002",
    transactionId: "txn_00000000000000000000000003",
};
const BANK_EXAMPLE = {
    amountMinor: "-501",
    currency: "aud",
    description: "Example Café ref: A1234567800 test@example.com",
    merchantName: "Example Café",
    previousMerchantId: "previous-published-merchant",
};
const CATALOGUE_ENTRY = {
    id: "published-merchant",
    kind: "business",
    name: "Example Café",
};
const CSRF = "1".repeat(128);

/** Send the same owner-authenticated JSON envelope as the correction dialog. */
const post = (
    command: Record<string, unknown>,
    includeCsrf = true,
): Promise<Response> =>
    POST(
        new NextRequest(
            "https://stash.example/api/transactions/merchant-correction",
            {
                method: "POST",
                headers: {
                    host: "stash.example",
                    origin: "https://stash.example",
                    "content-type": "application/json",
                    cookie: `${CSRF_COOKIE_NAME}=${CSRF}`,
                    ...(includeCsrf ? { [PORTAL_CSRF_HEADER]: CSRF } : {}),
                },
                body: JSON.stringify(command),
            },
        ),
    );

beforeEach(() => {
    vi.clearAllMocks();
    mocked.sharing.mockResolvedValue(true);
    mocked.replay.mockResolvedValue(null);
    mocked.local.mockResolvedValue([]);
    vi.stubEnv("AUTH_SECRET", "example-signing-secret-do-not-use-1234");
    mocked.user.mockResolvedValue(USER);
    mocked.preview.mockResolvedValue({
        transaction: BANK_EXAMPLE,
        activeCorrection: null,
        similarCount: 0,
        reviewableTransactions: [],
    });
    mocked.save.mockImplementation(async (_owner, _command, prepare) => {
        if (prepare)
            await prepare(
                { transaction: BANK_EXAMPLE, merchantId: MERCHANT_ID },
                {},
            );

        return {
            merchantId: MERCHANT_ID,
            similarCount: 0,
            correctionId: CORRECTION_ID,
        };
    });
    mocked.lookup.mockResolvedValue([CATALOGUE_ENTRY]);
    mocked.search.mockResolvedValue([]);
    mocked.status.mockResolvedValue(null);
});

afterEach(() => vi.unstubAllEnvs());

describe("transaction merchant corrections", () => {
    it("returns an owned receipt before sharing policy and hosted lookup on retry", async () => {
        mocked.replay.mockResolvedValue({
            correctionId: CORRECTION_ID,
            similarCount: 3,
            merchantId: MERCHANT_ID,
        });
        mocked.status.mockResolvedValueOnce({ state: "sent" });
        mocked.sharing.mockResolvedValue(false);

        const response = await post({
            action: "apply",
            ...IDENTITY,
            requestId: REQUEST_ID,
            target: { source: "community", id: CATALOGUE_ENTRY.id },
            applyToSimilar: false,
            consent: { version: 1, preview: "a".repeat(64) },
        });

        expect(await response.json()).toEqual({
            correctionId: CORRECTION_ID,
            requestId: REQUEST_ID,
            similarCount: 3,
            contributionQueued: true,
        });
        expect(mocked.replay).toHaveBeenCalledWith(
            USER,
            expect.objectContaining({
                transactionId: MERCHANT_ID,
            }),
            REQUEST_ID,
        );
        expect(mocked.lookup).not.toHaveBeenCalled();
        expect(mocked.sharing).not.toHaveBeenCalled();
        expect(mocked.save).not.toHaveBeenCalled();
    });

    it("keeps linked brands selectable as parents and shows branch locality without a pin", async () => {
        mocked.local.mockResolvedValue([
            {
                merchantId: MERCHANT_ID,
                name: "Birch",
                remoteId: "birch",
                kind: "brand",
            },
            {
                merchantId: "00000000000000000000000004",
                name: "Birch",
                kind: "branch",
                locality: "Perth",
            },
        ]);
        const brand = { id: "birch", name: "Birch", kind: "brand" };
        mocked.lookup.mockResolvedValue([brand]);
        mocked.search.mockResolvedValue([brand]);

        const response = await post({ action: "search", query: "Birch" });
        expect((await response.json()).merchants).toEqual([
            { ...brand, source: "community" },
            expect.objectContaining({
                source: "local",
                kind: "branch",
                locality: "Perth",
            }),
        ]);
    });

    it("prefers a published merchant over its bundled copy while keeping other locations", async () => {
        const published = {
            ...CATALOGUE_ENTRY,
            kind: "branch",
            domain: "example.test",
            locality: "Perth",
            pending: false,
        };
        const bundled = {
            ...published,
            id: "legacy-example",
            kind: "business",
            localOnly: true,
        };
        const other = { ...bundled, id: "legacy-other", locality: "Fremantle" };
        mocked.search.mockResolvedValue([published]);
        mocked.lookup.mockResolvedValue([bundled, other]);

        const search = { action: "search", query: "Example Café" };
        const response = await post(search);
        expect(await response.json()).toEqual({
            merchants: [
                { ...published, source: "community" },
                { ...other, source: "community" },
            ],
            communityUnavailable: false,
        });

        // An unavailable service must leave the bundled results usable
        mocked.search.mockRejectedValueOnce(new Error("Offline"));
        const offline = await post(search);
        expect(await offline.json()).toMatchObject({
            merchants: [bundled, other],
            communityUnavailable: true,
        });
    });

    it("keeps local corrections available and blocks hosted actions after an opt-out", async () => {
        const { example } = await (
            await post({ action: "preview", ...IDENTITY })
        ).json();
        mocked.sharing.mockResolvedValue(false);
        const response = await post({ action: "preview", ...IDENTITY });
        expect(await response.json()).toMatchObject({
            sharingAvailable: false,
            example: null,
        });

        // Searches can still use bundled matches without sending location or merchant queries
        const query = "Example Café";
        const local = await post({ action: "search", query });
        expect(await local.json()).toMatchObject({
            merchants: [CATALOGUE_ENTRY],
        });
        expect((await post({ action: "place", query })).status).toBe(503);
        expect(mocked.search).not.toHaveBeenCalled();
        expect(mocked.place).not.toHaveBeenCalled();

        // A preview acquired before the administrator opted out cannot authorise a new contribution
        const correction = {
            action: "apply",
            ...IDENTITY,
            requestId: REQUEST_ID,
            target: { source: "community", id: CATALOGUE_ENTRY.id },
            applyToSimilar: false,
        };
        const stale = await post({
            ...correction,
            consent: { version: 1, preview: example.token },
        });
        expect(stale.status).toBe(503);
        expect(mocked.save).not.toHaveBeenCalled();
        expect((await post(correction)).status).toBe(200);
        expect(mocked.enqueue).not.toHaveBeenCalled();
    });

    it("updates only the selected local transaction without sending a donation", async () => {
        const result = await post({
            action: "apply",
            ...IDENTITY,
            requestId: REQUEST_ID,
            target: { source: "community", id: CATALOGUE_ENTRY.id },
            applyToSimilar: false,
        });

        expect(result.status).toBe(200);
        expect(mocked.save).toHaveBeenCalledWith(
            USER,
            expect.objectContaining({ applyToSimilar: false }),
            undefined,
        );
        expect(mocked.enqueue).not.toHaveBeenCalled();
        expect(mocked.search).not.toHaveBeenCalled();
    });

    it("queues precisely the minimized example reviewed by the owner", async () => {
        const response = await post({ action: "preview", ...IDENTITY });
        const preview = await response.json();
        expect(response.headers.get("cache-control")).toContain("no-store");
        expect(preview.example.description).toBe(
            "Example Café [reference] [email]",
        );

        const applied = await post({
            action: "apply",
            ...IDENTITY,
            requestId: REQUEST_ID,
            target: { source: "community", id: CATALOGUE_ENTRY.id },
            applyToSimilar: false,
            consent: { version: 1, preview: preview.example.token },
        });

        expect(applied.status).toBe(200);
        expect(mocked.enqueue).toHaveBeenCalledWith(
            {},
            {
                ownerId: USER,
                localMerchantId: MERCHANT_ID,
                report: {
                    idempotencyKey: REQUEST_ID,
                    consentVersion: 1,
                    example: {
                        amountMinor: "-501",
                        currency: "AUD",
                        description: "Example Café [reference] [email]",
                        merchantName: "Example Café",
                    },
                    target: { id: CATALOGUE_ENTRY.id },
                    previousMerchantId: BANK_EXAMPLE.previousMerchantId,
                },
                file: undefined,
            },
        );
    });

    it("rejects a report without consent and a changed transaction example", async () => {
        const { example } = await (
            await post({ action: "preview", ...IDENTITY })
        ).json();
        const command = {
            action: "apply",
            ...IDENTITY,
            requestId: REQUEST_ID,
            target: {
                source: "new",
                report: { name: "Example Café", kind: "business" },
            },
            applyToSimilar: false,
        };

        expect((await post(command)).status).toBe(400);
        mocked.save.mockImplementation(async (_owner, _command, prepare) =>
            prepare(
                {
                    transaction: { ...BANK_EXAMPLE, amountMinor: "-502" },
                    merchantId: MERCHANT_ID,
                },
                {},
            ),
        );
        const rejected = await post({
            ...command,
            consent: { version: 1, preview: example.token },
        });
        expect(rejected.status).toBe(409);
        expect(mocked.enqueue).not.toHaveBeenCalled();
    });

    it("does not attempt hosted search or transaction lookup without CSRF proof", async () => {
        expect(
            (await post({ action: "search", query: "Example Café" }, false))
                .status,
        ).toBe(403);
        expect(mocked.search).not.toHaveBeenCalled();
        expect(mocked.preview).not.toHaveBeenCalled();
    });

    it("stores and enqueues one oriented canonical JPEG without relaying the original", async () => {
        const { example } = await (
            await post({ action: "preview", ...IDENTITY })
        ).json();
        const original = await sharp({
            create: {
                width: 320,
                height: 240,
                channels: 3,
                background: "#1155cc",
            },
        })
            .withMetadata({ orientation: 6 })
            .jpeg()
            .toBuffer();
        const result = await post({
            action: "apply",
            ...IDENTITY,
            requestId: REQUEST_ID,
            target: {
                source: "new",
                report: { kind: "business", name: "Example Café" },
            },
            applyToSimilar: false,
            consent: { version: 1, preview: example.token },
            logo: {
                type: "image/jpeg",
                base64: original.toString("base64"),
                crop: { x: 0, y: 0.125, width: 1, height: 0.75 },
            },
        });

        expect(result.status).toBe(200);
        const local = mocked.saveLogo.mock.calls[0]?.[1];
        const outbound = mocked.enqueue.mock.calls[0]?.[1];
        expect(outbound.file.bytes).toBe(local.bytes);
        expect(outbound.report).not.toHaveProperty("crop");
        const image = await sharp(local.bytes).metadata();
        expect(image).toEqual(
            expect.objectContaining({
                format: "jpeg",
                width: 128,
                height: 128,
                isProgressive: true,
                chromaSubsampling: "4:2:0",
            }),
        );
        expect(image.exif).toBeUndefined();
        expect(image.orientation).toBeUndefined();
    });
});
