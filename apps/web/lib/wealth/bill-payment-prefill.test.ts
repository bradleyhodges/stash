import {
    billMerchantNames,
    matchBillTransactions,
    matchesBillConditions,
    transactionIdentity,
} from "@repo/database/budget-matching/matcher";
import { suggestBillPaymentPrefill } from "@repo/database/budget-matching/prefill";
import { billMatchingRuleSchema } from "@repo/database/budget-matching/schemas";
import {
    type BillMatchingRule,
    type BillTransaction,
    billTransactionKey,
} from "@repo/database/budget-matching/types";
import { describe, expect, it } from "vitest";

const charge = (
    date: string,
    amount = -100,
    merchant = "Acme",
): BillTransaction => ({
    id: date,
    connectionId: "connection",
    accountId: "account",
    date,
    amount,
    merchant,
    merchantId: null,
    currency: "AUD",
    description: "ACME PAYMENT",
    status: "booked",
    isTransfer: false,
});
const rule: BillMatchingRule = {
    id: "01ARZ3NDEKTSV4RRFFQ69G5FAV",
    sourceKey: "budget:bill",
    name: "Bill",
    enabled: true,
    currency: "AUD",
    merchantId: null,
    merchantName: "Acme",
    amount: 100,
    amountTolerance: 5,
    intervalDays: null,
    intervalToleranceDays: 0,
    descriptionKeywords: ["payment"],
    seedTransactions: [],
};

describe("bill payment suggestions", () => {
    it.each([
        [
            ["2026-07-30", "2026-08-30", "2026-09-30"],
            "2026-10-13",
            "2026-10-30",
        ],
        [["2026-01-30", "2026-02-28"], "2026-03-13", "2026-03-30"],
        [["2026-01-31", "2026-02-28"], "2026-03-13", "2026-03-31"],
        [["2028-01-31", "2028-02-29"], "2028-03-13", "2028-03-31"],
        [
            ["2026-07-31", "2026-08-31", "2026-09-30"],
            "2026-10-13",
            "2026-10-31",
        ],
    ])(
        "preserves the observed calendar day across short months: %j",
        (dates, asOf, expected) => {
            expect(
                suggestBillPaymentPrefill(
                    dates.map((date) => charge(date)),
                    asOf,
                ),
            ).toMatchObject({ frequency: "month", nextDue: expected });
        },
    );
    it("uses the mean of every selected amount plus ten percent, not the range midpoint", () => {
        const result = suggestBillPaymentPrefill(
            [
                charge("2026-07-31", -30),
                charge("2026-08-31", -60),
                charge("2026-09-30", -150),
            ],
            "2026-10-13",
        );
        expect(result).toEqual({
            amount: 88,
            merchant: "Acme",
            frequency: "month",
            nextDue: "2026-10-31",
        });
    });
    it("does not change a schedule from one payment or same-day purchases", () => {
        for (const rows of [
            [charge("2026-10-01")],
            [charge("2026-10-01"), { ...charge("2026-10-01"), id: "second" }],
        ])
            expect(suggestBillPaymentPrefill(rows, "2026-10-13")).toMatchObject(
                { amount: 110, frequency: null, nextDue: null },
            );
    });
    it("infers every two months and advances to the next due calendar date", () => {
        expect(
            suggestBillPaymentPrefill(
                [charge("2026-05-31"), charge("2026-07-31")],
                "2026-10-13",
            ),
        ).toMatchObject({ frequency: "two-months", nextDue: "2026-11-30" });
    });
    it.each([
        [[40], "2026-02-11", "2026-03-22"],
        [[37, 43], "2026-03-23", "2026-05-01"],
        [[40, 41], "2026-03-24", "2026-05-03"],
        [[40, 41], "2026-05-03", "2026-05-03"],
        [[40, 41], "2026-05-04", "2026-06-12"],
        [[40], "2026-07-20", "2026-07-20"],
    ])(
        "suggests a date from consistent nonstandard gaps %j without changing cadence",
        (gaps, asOf, expected) => {
            let day = Date.parse("2026-01-01");
            const rows = [charge("2026-01-01")];
            for (const gap of gaps) {
                day += gap * 86_400_000;
                rows.push(charge(new Date(day).toISOString().slice(0, 10)));
            }
            expect(suggestBillPaymentPrefill(rows, asOf)).toMatchObject({
                frequency: null,
                nextDue: expected,
            });
        },
    );
    it("does not suggest a date when a gap deviates by more than three days from the mean", () => {
        expect(
            suggestBillPaymentPrefill(
                [
                    charge("2026-01-01"),
                    charge("2026-02-06"),
                    charge("2026-03-22"),
                ],
                "2026-03-23",
            ),
        ).toMatchObject({ frequency: null, nextDue: null });
    });
    it("keeps estimates independent of selection order and uses the latest named payee", () => {
        const older = charge("2026-08-01", -10, "Old name"),
            newer = charge("2026-09-01", -20, "New name");
        expect(suggestBillPaymentPrefill([newer, older], "2026-10-13")).toEqual(
            suggestBillPaymentPrefill([older, newer], "2026-10-13"),
        );
        expect(
            suggestBillPaymentPrefill([newer, older], "2026-10-13").merchant,
        ).toBe("New name");
    });
    it("does not invent a cadence from irregular gaps", () => {
        expect(
            suggestBillPaymentPrefill(
                [
                    charge("2026-08-01"),
                    charge("2026-08-18"),
                    charge("2026-10-01"),
                ],
                "2026-10-13",
            ).frequency,
        ).toBeNull();
    });
});

describe("merchant aliases and explicitly selected past payments", () => {
    it("matches any alias while still requiring all other conditions", () => {
        const aliases = {
            ...rule,
            merchantNames: ["ACME ONLINE", "Acme Store"],
        };
        expect(
            matchesBillConditions(
                aliases,
                charge("2026-10-01", -100, "acme online"),
            ),
        ).toBe(true);
        expect(
            matchesBillConditions(aliases, charge("2026-10-01", -100, "Acme")),
        ).toBe(true);
        expect(
            matchesBillConditions(
                aliases,
                charge("2026-10-01", -110, "Acme Store"),
            ),
        ).toBe(false);
        expect(
            matchesBillConditions(aliases, {
                ...charge("2026-10-01", -100, "Acme Store"),
                description: "REFUND",
            }),
        ).toBe(false);
        expect(
            billMerchantNames({
                merchantName: " Acme ",
                merchantNames: ["ACME", "Acme Store"],
            }),
        ).toEqual(["ACME", "Acme Store"]);
    });
    it("accepts legacy single names and bounded new alias-only rules", () => {
        expect(billMatchingRuleSchema.safeParse(rule).success).toBe(true);
        expect(
            billMatchingRuleSchema.safeParse({
                ...rule,
                merchantName: null,
                merchantNames: ["Acme"],
                amount: null,
                amountTolerance: 0,
                descriptionKeywords: [],
            }).success,
        ).toBe(true);
        expect(
            billMatchingRuleSchema.safeParse({
                ...rule,
                merchantNames: Array.from(
                    { length: 21 },
                    (_, i) => `Merchant ${i}`,
                ),
            }).success,
        ).toBe(false);
    });
    it("links a selected truncated historical descriptor independently of future conditions", () => {
        const row = {
            ...charge("2026-09-01", -33.3, ""),
            description: "DEBIT CARD PURCHASE DEPARTMENT OF TRANSPOR PERTH AUS",
        };
        const configured = {
            ...rule,
            merchantName: "Transport WA",
            amount: 33.3,
            descriptionKeywords: ["transport", "wa", "perth", "aus"],
            seedTransactions: [transactionIdentity(row)],
        };
        expect(matchesBillConditions(configured, row)).toBe(false);
        expect(
            matchBillTransactions([configured], [row]).get(
                billTransactionKey(transactionIdentity(row)),
            )?.id,
        ).toBe(rule.id);
        for (const overrides of [
            { currency: "USD" },
            { status: "pending" },
            { isTransfer: true },
            { amount: 33.3 },
        ])
            expect(
                matchBillTransactions([configured], [{ ...row, ...overrides }])
                    .size,
            ).toBe(0);
        expect(
            matchBillTransactions(
                [configured],
                [{ ...row, id: "not-selected" }],
            ).size,
        ).toBe(0);
    });
});
