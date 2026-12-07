import { z } from "zod/v4";

const amount = z.number().finite();

const identity = { id: z.string(), name: z.string(), currency: z.string() };

const date = z.iso.date().nullable();

const frequency = z.enum([
    "week",
    "fortnight",
    "month",
    "two-months",
    "quarter",
    "year",
]);

/** Versioned financial fields survive renames and archival without storing provider payloads. */
export const snapshotDetailsSchema = z.strictObject({
    version: z.literal(1),
    assets: z.array(
        z.strictObject({
            ...identity,
            kind: z.enum(["property", "vehicle", "other"]),
            purchaseValue: amount,
            currentValue: amount,
            valuationDate: date,
            isPrimaryResidence: z.boolean(),
            otherType: z
                .enum(["gold", "silver", "platinum", "other"])
                .nullable(),
            quantityGrams: amount.nullable(),
        }),
    ),
    accounts: z.array(
        z.strictObject({
            ...identity,
            type: z.string(),
            balance: amount.nullable(),
            observedAt: z.string().nullable(),
            freshness: z.string().nullable(),
            includedInTotals: z.boolean(),
        }),
    ),
    holdings: z.array(
        z.strictObject({
            ...identity,
            symbol: z.string(),
            type: z.string(),
            units: amount,
            currentPrice: amount,
            currentValue: amount,
            priceDate: date,
        }),
    ),
    superAccounts: z.array(
        z.strictObject({
            ...identity,
            balance: amount,
            balanceDate: date,
        }),
    ),
    liabilities: z.array(
        z.strictObject({
            ...identity,
            type: z.string(),
            balance: amount.nullable(),
            startBalance: amount,
            interestRate: amount.nullable(),
            repaymentAmount: amount.nullable(),
            creditMinimumPercentage: amount.nullable().optional(),
            creditMinimumFloor: amount.nullable().optional(),
            repaymentFrequency: frequency.nullable(),
            startDate: date,
            endDate: date,
            nextPaymentDate: date,
            rateType: z.enum(["FIXED", "VARIABLE"]).nullable(),
            repaymentType: z
                .enum(["PRINCIPAL_AND_INTEREST", "INTEREST_ONLY"])
                .nullable(),
            balanceSource: z.enum(["manual", "bank"]),
            linkedAccountId: z.string().nullable(),
            observedAt: z.string().nullable(),
        }),
    ),
});

export type WealthSnapshotDetails = z.infer<typeof snapshotDetailsSchema>;
