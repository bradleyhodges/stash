import {
    classifyReceipt,
    receiptDate,
    sourceKey,
    targetKey,
} from "@repo/database/income/matching";
import {
    reconcileRentalPayments,
    rentalDueDates,
} from "@repo/database/income/rental-payments";
import { assertRentalScheduleUpdate } from "@repo/database/income/rental-schedule";
import { rentalInputSchema } from "@repo/database/income/schemas";
import type {
    IncomeReceipt,
    IncomeRule,
    RentalInput,
} from "@repo/database/income/types";
import { describe, expect, it } from "vitest";

const rental: RentalInput & { id: string } = {
    id: "rental",
    name: "Agreement",
    propertyId: "property",
    amount: 500,
    currency: "AUD",
    frequency: "week",
    startDate: "2026-10-01",
    endDate: null,
    nextDue: "2026-10-01",
    linkedAccountId: "account",
    paymentProvider: "bank",
};
function receipt(
    amount: number | null,
    overrides: Partial<IncomeReceipt> = {},
): IncomeReceipt {
    return {
        source: {
            provider: "bank",
            connectionId: "connection",
            accountId: "account",
            transactionId: String(amount),
        },
        accountName: "Account",
        date: "2026-10-01",
        description: "Rent",
        customerId: null,
        metadata: {},
        currency: "AUD",
        amount,
        fee: 0,
        net: amount,
        kind: amount !== null && amount < 0 ? "refund" : "income",
        observedAt: "2026-10-01T00:00:00Z",
        classification: "automatic",
        target: { type: "rental", id: rental.id },
        targetName: rental.name,
        matchingRuleIds: ["rule"],
        ...overrides,
    };
}
describe("rent reconciliation", () => {
    it("automatically matches separate agreement dates while retaining manual late arrears attribution", () => {
        const targets = new Map([
            [
                targetKey("rental", "old"),
                {
                    currency: "AUD",
                    account: "account",
                    name: "Old terms",
                    matchFrom: "2026-10-01",
                    matchThrough: "2026-10-14",
                },
            ],
            [
                targetKey("rental", "new"),
                {
                    currency: "AUD",
                    account: "account",
                    name: "New terms",
                    matchFrom: "2026-10-15",
                },
            ],
        ]);
        const rules: IncomeRule[] = ["old", "new"].map((id) => ({
            id,
            name: "Rent",
            provider: "bank",
            field: "description",
            metadataKey: null,
            match: "exact",
            pattern: "Rent",
            connectionId: "connection",
            accountId: "account",
            target: { type: "rental", id },
            enabled: true,
        }));
        const payment = { ...receipt(500), providerAccount: "account" };
        expect(
            classifyReceipt(
                { ...payment, date: "2026-10-14" },
                rules,
                new Map(),
                targets,
            ),
        ).toMatchObject({
            classification: "automatic",
            target: { type: "rental", id: "old" },
        });
        expect(
            classifyReceipt(
                { ...payment, date: "2026-10-15" },
                rules,
                new Map(),
                targets,
            ),
        ).toMatchObject({
            classification: "automatic",
            target: { type: "rental", id: "new" },
        });
        expect(
            classifyReceipt(
                { ...payment, date: "2026-10-18" },
                rules,
                new Map([
                    [sourceKey(payment.source), { type: "rental", id: "old" }],
                ]),
                targets,
            ),
        ).toMatchObject({
            classification: "manual",
            target: { type: "rental", id: "old" },
        });
    });
    it("validates an earlier receipt window while rejecting dates after the first due cycle", () => {
        const input = { ...rental, propertyId: "00000000000000000000000001" };
        const { id: _id, ...values } = input;
        values.linkedAccountId = null;
        expect(
            rentalInputSchema.safeParse({
                ...values,
                paymentStartDate: "2026-09-25",
            }).success,
        ).toBe(true);
        expect(
            rentalInputSchema.safeParse({
                ...values,
                paymentStartDate: "2026-10-02",
            }).success,
        ).toBe(false);
    });
    it("preserves past rent terms and arrears when ending an agreement for a new rate", () => {
        for (const change of [
            { amount: 550 },
            { frequency: "month" as const },
            { nextDue: "2026-10-08" },
            { startDate: "2026-10-02" },
            { endDate: "2026-10-07" },
        ])
            expect(() =>
                assertRentalScheduleUpdate(
                    rental,
                    { ...rental, ...change },
                    "2026-10-09",
                ),
            ).toThrow("past due cycles");
        const ended = {
            ...rental,
            endDate: "2026-10-08",
            paymentStartDate: "2026-09-25",
        };
        expect(() =>
            assertRentalScheduleUpdate(rental, ended, "2026-10-09"),
        ).not.toThrow();
        expect(
            reconcileRentalPayments(ended, [receipt(500)], "2026-11-01"),
        ).toMatchObject({ expected: 1000, overdue: 500 });
        expect(() =>
            assertRentalScheduleUpdate(
                rental,
                { ...rental, amount: 550 },
                "2026-09-30",
            ),
        ).not.toThrow();
        expect(() =>
            assertRentalScheduleUpdate(
                { ...rental, paymentProvider: undefined },
                { ...rental, amount: 550 },
                "2026-10-09",
            ),
        ).not.toThrow();
    });
    it("leaves existing agreements unconfigured rather than inferring a payment source", () => {
        expect(
            reconcileRentalPayments(
                { ...rental, paymentProvider: undefined },
                [],
                "2026-10-18",
            ).status,
        ).toBe("setup_required");
    });
    it("checks every cycle including arrears older than a year and respects lease end", () => {
        const result = reconcileRentalPayments(
            {
                ...rental,
                startDate: "2024-01-01",
                nextDue: "2024-01-01",
                endDate: "2025-01-01",
                frequency: "month",
            },
            [],
            "2026-10-18",
        );
        expect(result).toMatchObject({
            dueCount: 13,
            overdue: 6500,
            oldestUnpaidDue: "2024-01-01",
        });
    });
    it("keeps monthly dates anchored through leap days and supports all rental frequencies", () => {
        expect(
            rentalDueDates(
                {
                    ...rental,
                    nextDue: "2024-01-31",
                    startDate: "2024-01-01",
                    frequency: "month",
                },
                "2024-04-30",
            ),
        ).toEqual(["2024-01-31", "2024-02-29", "2024-03-31", "2024-04-30"]);
        expect(
            rentalDueDates(
                { ...rental, frequency: "two-months" },
                "2027-02-01",
            ),
        ).toEqual(["2026-10-01", "2026-12-01", "2027-02-01"]);
        expect(
            rentalDueDates({ ...rental, frequency: "quarter" }, "2027-02-01"),
        ).toEqual(["2026-10-01", "2027-01-01"]);
        expect(
            rentalDueDates({ ...rental, frequency: "year" }, "2027-10-01"),
        ).toHaveLength(2);
        expect(
            rentalDueDates({ ...rental, frequency: "fortnight" }, "2026-10-16"),
        ).toHaveLength(2);
    });
    it("does not consider today's payment overdue and accounts for partial payments exactly", () => {
        const result = reconcileRentalPayments(
            rental,
            [receipt(700.1), receipt(49.9)],
            "2026-10-08",
        );
        expect(result).toMatchObject({
            expected: 1000,
            received: 750,
            outstanding: 250,
            overdue: 0,
            status: "current",
            oldestUnpaidDue: "2026-10-08",
        });
        expect(
            reconcileRentalPayments(
                rental,
                [receipt(700.1), receipt(49.9)],
                "2026-10-09",
            ).overdue,
        ).toBe(250);
    });
    it("reopens arrears when a deposit disappears or a matched reversal arrives", () => {
        expect(
            reconcileRentalPayments(rental, [receipt(500)], "2026-10-02")
                .status,
        ).toBe("current");
        expect(reconcileRentalPayments(rental, [], "2026-10-02").overdue).toBe(
            500,
        );
        expect(
            reconcileRentalPayments(
                rental,
                [receipt(500), receipt(-200)],
                "2026-10-02",
            ),
        ).toMatchObject({ received: 300, overdue: 200 });
    });
    it("deduplicates source identities and excludes other providers, currency, destinations and uncertain matches", () => {
        const paid = receipt(100);
        const receipts = [
            paid,
            paid,
            receipt(1000, { currency: "USD" }),
            receipt(1000, { classification: "ambiguous", target: null }),
            receipt(1000, { target: { type: "rental", id: "other" } }),
            receipt(1000, {
                source: {
                    provider: "stripe",
                    connectionId: "stripe",
                    transactionId: "payout",
                },
            }),
        ];
        expect(
            reconcileRentalPayments(rental, receipts, "2026-10-02"),
        ).toMatchObject({ received: 100, overdue: 400 });
    });
    it("uses Stripe principal after refunds and restored disputes, before processing fees", () => {
        const stripeRental = { ...rental, paymentProvider: "stripe" as const };
        const stripe = (amount: number, id: string) =>
            receipt(amount, {
                source: {
                    provider: "stripe",
                    connectionId: "stripe",
                    transactionId: id,
                },
                fee: amount > 0 ? 15 : 0,
                net: amount > 0 ? amount - 15 : amount,
            });
        expect(
            reconcileRentalPayments(
                stripeRental,
                [stripe(500, "charge")],
                "2026-10-02",
            ).overdue,
        ).toBe(0);
        expect(
            reconcileRentalPayments(
                stripeRental,
                [stripe(500, "charge"), stripe(-500, "dispute")],
                "2026-10-02",
            ).overdue,
        ).toBe(500);
        expect(
            reconcileRentalPayments(
                stripeRental,
                [
                    stripe(500, "charge"),
                    stripe(-500, "dispute"),
                    stripe(500, "won"),
                ],
                "2026-10-02",
            ).overdue,
        ).toBe(0);
    });
    it("does not use missing amounts or unattributed Stripe reversals to claim rent is covered", () => {
        expect(
            reconcileRentalPayments(rental, [receipt(null)], "2026-10-02")
                .status,
        ).toBe("review");
        const source = {
            provider: "stripe" as const,
            connectionId: "stripe",
            transactionId: "charge",
        };
        expect(
            reconcileRentalPayments(
                { ...rental, paymentProvider: "stripe" },
                [
                    receipt(500, { source }),
                    receipt(-500, {
                        source: { ...source, transactionId: "dispute" },
                        target: null,
                        classification: "unassigned",
                    }),
                ],
                "2026-10-02",
            ),
        ).toMatchObject({ status: "review", unassignedReversals: 1 });
        expect(
            reconcileRentalPayments(
                { ...rental, paymentProvider: "stripe" },
                [
                    receipt(500, { source }),
                    receipt(-500, {
                        source: { ...source, transactionId: "linked-refund" },
                    }),
                    receipt(500, {
                        source: { ...source, transactionId: "restoration" },
                        isReversal: true,
                        target: null,
                        classification: "unassigned",
                    }),
                ],
                "2026-10-02",
            ),
        ).toMatchObject({
            status: "review",
            overdue: 500,
            unassignedReversals: 1,
        });
    });
    it("keeps pretracking receipts and their linked reversals outside the opening balance", () => {
        expect(
            reconcileRentalPayments(
                rental,
                [
                    receipt(500, { date: "2026-09-30" }),
                    receipt(-500, { relatedPaymentDate: "2026-09-30" }),
                    receipt(500),
                ],
                "2026-10-02",
            ),
        ).toMatchObject({ received: 500, overdue: 0 });
    });
    it("credits explicitly included advance rent without adding earlier due cycles, then reopens arrears after a refund", () => {
        const advanceRental = {
            ...rental,
            paymentStartDate: "2026-09-25",
            paymentProvider: "stripe" as const,
        };
        const advance = receipt(500, {
            date: "2026-09-28",
            source: {
                provider: "stripe",
                connectionId: "stripe",
                transactionId: "advance",
            },
        });
        expect(
            reconcileRentalPayments(advanceRental, [advance], "2026-10-02"),
        ).toMatchObject({
            trackingFrom: "2026-10-01",
            paymentsFrom: "2026-09-25",
            dueCount: 1,
            expected: 500,
            received: 500,
            overdue: 0,
            status: "current",
        });
        const refund = receipt(-200, {
            date: "2026-10-02",
            relatedPaymentDate: advance.date,
            source: { ...advance.source, transactionId: "refund" },
        });
        expect(
            reconcileRentalPayments(
                advanceRental,
                [advance, refund],
                "2026-10-02",
            ),
        ).toMatchObject({
            received: 300,
            overdue: 200,
            status: "overdue",
        });
        expect(
            reconcileRentalPayments(advanceRental, [advance], "2026-09-30"),
        ).toMatchObject({
            dueCount: 0,
            received: 500,
            overdue: 0,
        });
    });
    it("uses personal civil dates across DST and keeps bank date-only values unchanged", () => {
        expect(receiptDate("2026-10-01T00:30:00Z", "Pacific/Honolulu")).toBe(
            "2026-09-30",
        );
        expect(receiptDate("2026-10-01T00:30:00Z", "Pacific/Kiritimati")).toBe(
            "2026-10-01",
        );
        expect(receiptDate("2026-10-04T15:00:00Z", "Australia/Sydney")).toBe(
            "2026-10-05",
        );
        expect(receiptDate("2026-10-01", "Pacific/Honolulu")).toBe(
            "2026-10-01",
        );
    });
});
