import { getDatabase } from "@repo/database/drizzle/client";
import type { ReceiptCandidate } from "@repo/database/income/matching";
import {
    bankCandidates,
    classifyIncomeCandidates,
    readIncomeReceipts,
} from "@repo/database/income/receipts";
import { readRentalPaymentStatuses } from "@repo/database/income/rental-payment-read";
import {
    closeNativeFixtures,
    nativeTableFixture,
} from "@repo/database/tests/native-table-fixture";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const config = vi.hoisted(() => ({ is_stripe_api_enabled: true }));
vi.mock("@repo/database/instance-config", () => ({
    getInstanceConfig: async () => config,
}));
vi.mock("server-only", () => ({}));
vi.mock("@repo/database/drizzle/client", () => ({ getDatabase: vi.fn() }));
afterEach(closeNativeFixtures);
beforeEach(() => {
    config.is_stripe_api_enabled = true;
});
const id = (n: number) => String(n).padStart(26, "0");
type Row = Record<string, unknown>;
const agreement = {
    id: id(1),
    user: "owner",
    name: "Agreement",
    amount: 500,
    currency: "AUD",
    frequency: "week",
    start_date: "2026-10-01",
    next_due: "2026-10-01",
    end_date: null,
    linked_account: id(2),
    payment_provider: "bank",
    property_id: id(3),
    deleted_at: null,
    property: {
        id: id(3),
        user: "owner",
        name: "Home",
        currency: "AUD",
        deleted_at: null,
    },
};
async function client(tables: Record<string, Row[]>) {
    tables = {
        redbark_account: [
            {
                id: id(2),
                user: "owner",
                user_redbark_id: id(4),
                is_livemode: true,
                deleted_at: null,
                user_redbark: {
                    user: "owner",
                    last_synced_at: "2026-10-02T11:00:00Z",
                },
            },
        ],
        stripe_connection: [
            {
                id: id(4),
                user: "owner",
                livemode: true,
                disabled_at: null,
                last_error_code: null,
                last_success_at: "2026-10-02T11:00:00Z",
                sync_cursor: null,
                sync_until: null,
            },
        ],
        user_preferences: [
            { user: "owner", is_stripe_integration_enabled: true },
        ],
        ...tables,
    };
    const { db, calls } = await nativeTableFixture(tables);

    return { db, requests: calls };
}

function bank(transaction: number, amount: number, extra: Row = {}): Row {
    return {
        id: id(transaction),
        user_redbark_id: id(4),
        account_id: id(2),
        date: "2026-10-01",
        amount,
        currency: "AUD",
        description: "Rent",
        status: "posted",
        deleted_at: null,
        merchant: null,
        merchant_name: null,
        observed_at: "2026-10-01T00:00:00Z",
        redbark_account: {
            is_livemode: true,
            name: "Account",
            nickname: null,
            institution_logo: null,
            user: "owner",
            deleted_at: null,
        },
        user_redbark: { user: "owner" },
        redbark_category: null,
        ...extra,
    };
}
function assignment(transaction: number, provider = "bank"): Row {
    return {
        user: "owner",
        provider,
        connection_id: id(4),
        account_id: provider === "bank" ? id(2) : "",
        transaction_id: id(transaction),
        target_type: "rental",
        target_id: id(1),
    };
}
const stripeRule = {
    id: id(90),
    user: "owner",
    deleted_at: null,
    name: "Rent",
    provider: "stripe",
    field: "description",
    metadata_key: null,
    match: "exact",
    pattern: "Rent",
    connection_id: id(4),
    account_id: null,
    target_type: "rental",
    target_id: id(1),
    enabled: true,
};
function bankSource(
    accountId: string,
    lastSyncedAt: string | null,
    extra: Row = {},
): Row {
    return {
        id: accountId,
        user: "owner",
        user_redbark_id: accountId === id(2) ? id(4) : `source-${accountId}`,
        is_livemode: true,
        deleted_at: null,
        user_redbark: { user: "owner", last_synced_at: lastSyncedAt },
        ...extra,
    };
}
describe("owned rental receipt reads", () => {
    it("limits debit review at the database while retaining both signs for reconciliation", async () => {
        const { db, requests } = await client({
            redbark_transaction: [
                bank(10, 50000),
                bank(11, -20000),
                bank(12, 0),
                bank(13, 0, { amount: null }),
            ],
        });
        const query = {
            from: "2026-10-01",
            to: "2026-10-02",
            provider: "bank" as const,
            mode: "live" as const,
            page: 1,
            limit: 100,
        };
        expect(
            (
                await bankCandidates(db, "owner", {
                    ...query,
                    bankView: "debits",
                })
            ).map((row) => row.source.transactionId),
        ).toEqual([id(11)]);
        expect(
            (await bankCandidates(db, "owner", query)).map(
                (row) => row.source.transactionId,
            ),
        ).toEqual([id(10), id(11), id(13)]);
        const [debits, reconciliation] = requests.filter(
            (request) => request.table === "redbark_transaction",
        );
        expect(debits.sql).toContain("and t.amount<0");
        expect(reconciliation.sql).toContain(
            "(t.amount<>0 or t.amount is null)",
        );
        expect(debits.params.slice(0, 3)).toEqual(["owner", true, "owner"]);
        expect(debits.sql).toContain(
            'a."user"=$1 and a.is_livemode=$2 and u."user"=$3',
        );
    });
    it("keeps manual and automatic reversals in default receipt totals without showing unrelated debits", async () => {
        const { db } = await client({
            rental_income: [agreement],
            income_rule: [{ ...stripeRule, provider: "bank" }],
            redbark_transaction: [
                bank(10, 50000),
                bank(11, -20000, { description: "Manual reversal" }),
                bank(12, -10000, { description: "Groceries" }),
                bank(13, -5000),
            ],
            income_assignment: [assignment(11)],
        });
        vi.mocked(getDatabase).mockReturnValue(db);
        const result = await readIncomeReceipts("owner", {
            from: "2026-10-01",
            to: "2026-10-02",
            provider: "bank",
            mode: "live",
            page: 1,
            limit: 100,
        });
        expect(result.receipts.map((row) => row.source.transactionId)).toEqual([
            id(10),
            id(11),
            id(13),
        ]);
        expect(result.totals).toMatchObject([
            { received: 500, refunds: 250, net: 250, count: 3 },
        ]);
    });
    it("limits unscoped bank coverage to live receiving accounts compatible with the agreement", async () => {
        const { db } = await client({
            rental_income: [agreement],
            income_rule: [
                { ...stripeRule, provider: "bank", connection_id: null },
            ],
            redbark_account: [
                bankSource(id(2), "2026-10-02T11:00:00Z"),
                bankSource(id(6), null),
                bankSource(id(7), null, { is_livemode: false }),
                bankSource(id(8), null, { deleted_at: "2026-10-01T00:00:00Z" }),
            ],
        });
        const result = (
            await readRentalPaymentStatuses("owner", {
                db,
                now: new Date("2026-10-02T12:00:00Z"),
            })
        )[0];
        expect(result.status).toBe("overdue");
        expect(Date.parse(result.lastSyncedAt ?? "")).toBe(
            Date.parse("2026-10-02T11:00:00Z"),
        );
    });
    it.each([
        { lastSyncedAt: null, status: "review" },
        { lastSyncedAt: "2026-10-01T11:00:00Z", status: "review" },
        { lastSyncedAt: "2026-10-02T13:00:00Z", status: "review" },
        { lastSyncedAt: "2026-10-02T10:00:00Z", status: "overdue" },
    ])(
        "requires every eligible receiving source to complete a fresh sync ($lastSyncedAt)",
        async ({ lastSyncedAt, status }) => {
            const { db } = await client({
                rental_income: [{ ...agreement, linked_account: null }],
                income_rule: [
                    { ...stripeRule, provider: "bank", connection_id: null },
                ],
                redbark_account: [
                    bankSource(id(2), "2026-10-02T11:00:00Z"),
                    bankSource(id(6), lastSyncedAt),
                    bankSource(id(7), null, { is_livemode: false }),
                    bankSource(id(8), null, {
                        deleted_at: "2026-10-01T00:00:00Z",
                    }),
                ],
            });
            const result = (
                await readRentalPaymentStatuses("owner", {
                    db,
                    now: new Date("2026-10-02T12:00:00Z"),
                })
            )[0];
            expect(result.status).toBe(status);
            if (status === "overdue")
                expect(Date.parse(result.lastSyncedAt ?? "")).toBe(
                    Date.parse(lastSyncedAt ?? ""),
                );
        },
    );
    it.each([
        {
            now: "2026-10-02T02:00:00Z",
            lastSyncedAt: "2026-10-01T12:00:00Z",
            timezone: "Pacific/Honolulu",
            status: "current",
        },
        {
            now: "2026-11-02T04:30:00Z",
            lastSyncedAt: "2026-11-01T04:01:00Z",
            timezone: "America/New_York",
            status: "review",
        },
    ])(
        "uses the personal day and a 24-hour freshness bound in $timezone",
        async ({ now, lastSyncedAt, timezone, status }) => {
            const { db } = await client({
                rental_income: [agreement],
                redbark_account: [bankSource(id(2), lastSyncedAt)],
            });
            expect(
                (
                    await readRentalPaymentStatuses("owner", {
                        db,
                        now: new Date(now),
                        timezone,
                    })
                )[0].status,
            ).toBe(status);
        },
    );
    it("does not assign an adjustment when its original charge is ambiguous, even if its own description matches one rule", async () => {
        const { db } = await client({});
        const original: ReceiptCandidate = {
            source: {
                provider: "stripe",
                connectionId: id(4),
                transactionId: id(20),
            },
            providerAccount: id(4),
            accountName: "Stripe",
            date: "2026-10-01",
            currency: "AUD",
            amount: 500,
            fee: 0,
            net: 500,
            description: "Rent",
            customerId: "cus_rent",
            metadata: {},
            kind: "income",
            observedAt: "2026-10-02T11:00:00Z",
        };
        const refund: ReceiptCandidate = {
            ...original,
            source: { ...original.source, transactionId: id(21) },
            relatedSource: original.source,
            amount: -200,
            net: -200,
            kind: "refund",
            customerId: null,
            isReversal: true,
        };
        const restoration: ReceiptCandidate = {
            ...refund,
            source: { ...original.source, transactionId: id(22) },
            relatedSource: undefined,
            amount: 200,
            net: 200,
            kind: "income",
        };
        const { user: _user, deleted_at: _deleted, ...rule } = stripeRule;
        const rows = await classifyIncomeCandidates(
            db,
            "owner",
            [original, refund, restoration],
            {
                rules: [
                    rule,
                    {
                        ...rule,
                        id: id(91),
                        field: "customerId",
                        pattern: "cus_rent",
                        target_id: id(9),
                    },
                ],
                stripe: [{ id: id(4) }],
                employmentDtos: [],
                rentalDtos: [id(1), id(9)].map((rentalId) => ({
                    id: rentalId,
                    name: "Rent",
                    propertyId: id(3),
                    propertyName: "Home",
                    currency: "AUD",
                    linkedAccountId: null,
                })),
            },
        );
        expect(
            rows.find((row) => row.source.transactionId === id(20)),
        ).toMatchObject({ classification: "ambiguous", target: null });
        expect(
            rows.find((row) => row.source.transactionId === id(21)),
        ).toMatchObject({
            classification: "ambiguous",
            target: null,
            relatedPaymentDate: "2026-10-01",
        });
        expect(
            rows.find((row) => row.source.transactionId === id(22)),
        ).toMatchObject({
            classification: "unassigned",
            target: null,
            isReversal: true,
        });
    });
    it.each([
        { last_success_at: null },
        { last_success_at: "2026-10-01T11:00:00Z" },
        { sync_cursor: "next_page" },
        { sync_until: 123 },
        { disabled_at: "2026-10-02T11:00:00Z" },
        { last_error_code: "stripe_timeout" },
        { livemode: false },
    ])(
        "pauses overdue status for incomplete or unavailable Stripe history %o",
        async (change) => {
            const { db } = await client({
                rental_income: [{ ...agreement, payment_provider: "stripe" }],
                income_rule: [stripeRule],
                stripe_connection: [
                    {
                        id: id(4),
                        user: "owner",
                        livemode: true,
                        disabled_at: null,
                        last_error_code: null,
                        last_success_at: "2026-10-02T11:00:00Z",
                        sync_cursor: null,
                        sync_until: null,
                        ...change,
                    },
                ],
            });
            expect(
                (
                    await readRentalPaymentStatuses("owner", {
                        db,
                        now: new Date("2026-10-02T12:00:00Z"),
                    })
                )[0],
            ).toMatchObject({
                status: "review",
                overdue: 500,
                reviewReason: expect.stringContaining("complete"),
            });
        },
    );
    it("can confirm missing first rent from an explicitly matched Stripe source after a complete sync", async () => {
        const { db } = await client({
            rental_income: [{ ...agreement, payment_provider: "stripe" }],
            income_rule: [stripeRule],
        });
        expect(
            (
                await readRentalPaymentStatuses("owner", {
                    db,
                    now: new Date("2026-10-02T12:00:00Z"),
                })
            )[0],
        ).toMatchObject({ status: "overdue", overdue: 500 });
    });
    it("retains cached rent totals but requires review when Stripe is disabled globally", async () => {
        config.is_stripe_api_enabled = false;
        const { db } = await client({
            rental_income: [{ ...agreement, payment_provider: "stripe" }],
            income_rule: [stripeRule],
            stripe_transaction: [
                {
                    id: id(20),
                    user: "owner",
                    connection_id: id(4),
                    amount: 20000,
                    fee: 0,
                    net: 20000,
                    currency: "AUD",
                    date: "2026-10-01T02:00:00Z",
                    description: "Rent",
                    source_id: "ch_original",
                    related_source_id: null,
                    customer_id: null,
                    metadata: {},
                    type: "charge",
                    reporting_category: "charge",
                    status: "available",
                    observed_at: "2026-10-01T02:00:00Z",
                    stripe_connection: {
                        user: "owner",
                        name: "Stripe",
                        livemode: true,
                    },
                },
            ],
        });
        const [status] = await readRentalPaymentStatuses("owner", {
            db,
            now: new Date("2026-10-02T12:00:00Z"),
        });
        expect(status).toMatchObject({
            status: "review",
            received: 200,
            overdue: 300,
            reviewReason:
                "Stripe syncing is disabled. Cached payments may be incomplete.",
        });
        expect(status.lastSyncedAt).toBeUndefined();
        expect(status.payments).toHaveLength(1);
    });
    it("uses posted, undeleted deposits and assigned debits, excluding pending and other owners", async () => {
        const { db, requests } = await client({
            rental_income: [agreement],
            redbark_transaction: [
                bank(10, 50000),
                bank(11, -20000),
                bank(12, 50000, { status: "pending" }),
                bank(13, 50000, { deleted_at: "2026-10-02" }),
                bank(14, 50000, {
                    redbark_account: { user: "other", deleted_at: null },
                }),
                bank(15, 50000, {
                    redbark_account: {
                        user: "owner",
                        deleted_at: null,
                        is_livemode: false,
                    },
                }),
            ],
            income_assignment: [10, 11, 12, 13, 14, 15].map((n) =>
                assignment(n),
            ),
        });
        const result = await readRentalPaymentStatuses("owner", {
            db,
            now: new Date("2026-10-02T12:00:00Z"),
        });
        expect(result[0]).toMatchObject({
            received: 300,
            overdue: 200,
            status: "overdue",
        });
        expect(result[0].payments).toHaveLength(2);
        const query = requests.find(
            (request) => request.table === "redbark_transaction",
        );
        expect(query?.params.slice(0, 3)).toEqual(["owner", true, "owner"]);
        expect(query?.sql).toContain(
            'a."user"=$1 and a.is_livemode=$2 and u."user"=$3',
        );
        expect(query?.sql).toContain("t.status='posted'");
    });
    it("inherits refund attribution only from the same owned Stripe connection and excludes test mode", async () => {
        const stripe = (n: number, amount: number, extra: Row = {}): Row => ({
            id: id(n),
            user: "owner",
            connection_id: id(4),
            amount,
            fee: 0,
            net: amount,
            currency: "AUD",
            date: "2026-10-01T02:00:00Z",
            description: "",
            source_id: n === 20 ? "ch_original" : "re_refund",
            related_source_id: n === 20 ? null : "ch_original",
            customer_id: null,
            metadata: {},
            type: n === 20 ? "charge" : "adjustment",
            reporting_category: n === 20 ? "charge" : "dispute",
            status: "available",
            observed_at: "2026-10-01T02:00:00Z",
            stripe_connection: {
                user: "owner",
                name: "Stripe",
                livemode: true,
            },
            ...extra,
        });
        const { db, requests } = await client({
            rental_income: [{ ...agreement, payment_provider: "stripe" }],
            stripe_transaction: [
                stripe(20, 50000),
                stripe(21, -20000),
                stripe(22, -30000, { connection_id: id(44) }),
                stripe(23, 90000, {
                    stripe_connection: {
                        user: "owner",
                        name: "Test",
                        livemode: false,
                    },
                }),
            ],
            income_assignment: [assignment(20, "stripe")],
        });
        const result = await readRentalPaymentStatuses("owner", {
            db,
            now: new Date("2026-10-02T12:00:00Z"),
        });
        expect(result[0]).toMatchObject({ received: 300, overdue: 200 });
        expect(result[0].payments).toHaveLength(2);
        expect(
            requests
                .filter((request) => request.table === "stripe_transaction")
                .every(
                    (request) =>
                        request.params[0] === "owner" &&
                        request.params[1] === "owner",
                ),
        ).toBe(true);
    });
    it("propagates aborts without returning a partial or paid status", async () => {
        const { db } = await client({ rental_income: [agreement] });
        const abort = new AbortController();
        abort.abort();
        await expect(
            readRentalPaymentStatuses("owner", { db, signal: abort.signal }),
        ).rejects.toThrow();
    });
    it("reads the explicit advance-payment window without creating earlier rent dues", async () => {
        const { db, requests } = await client({
            rental_income: [{ ...agreement, payment_start_date: "2026-09-25" }],
            redbark_transaction: [bank(10, 50000, { date: "2026-09-28" })],
            income_assignment: [assignment(10)],
        });
        expect(
            (
                await readRentalPaymentStatuses("owner", {
                    db,
                    now: new Date("2026-10-02T12:00:00Z"),
                })
            )[0],
        ).toMatchObject({
            expected: 500,
            received: 500,
            overdue: 0,
            status: "current",
            paymentsFrom: "2026-09-25",
        });
        expect(
            requests.find((request) => request.table === "redbark_transaction")
                ?.params,
        ).toContain("2026-09-24");
    });
    it.each([null, "2026-10-01T11:00:00Z"])(
        "keeps unpaid rent under review when the bank has no completed sync today (%s)",
        async (last_synced_at) => {
            const { db } = await client({
                rental_income: [agreement],
                redbark_account: [
                    {
                        id: id(2),
                        user: "owner",
                        user_redbark_id: id(4),
                        is_livemode: true,
                        deleted_at: null,
                        user_redbark: { user: "owner", last_synced_at },
                    },
                ],
            });
            expect(
                (
                    await readRentalPaymentStatuses("owner", {
                        db,
                        now: new Date("2026-10-02T12:00:00Z"),
                    })
                )[0],
            ).toMatchObject({
                overdue: 500,
                status: "review",
                reviewReason: expect.stringContaining("complete"),
            });
        },
    );
});
