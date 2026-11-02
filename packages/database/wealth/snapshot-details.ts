import { z } from "zod/v4";

import { decimalUnits, fromDecimalUnits } from "../decimal";
import type {
    Asset,
    BankAccount,
    Holding,
    Liability,
    SuperAccount,
} from "./types";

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

/** Preserve source currencies and mark bank inclusion using the snapshot's reporting currency. */
export const snapshotDetails = (
    portfolio: {
        assets: Asset[];
        accounts: BankAccount[];
        holdings: Holding[];
        superAccounts: SuperAccount[];
        liabilities: Liability[];
    },
    currency = "AUD",
): WealthSnapshotDetails => {
    return snapshotDetailsSchema.parse({
        version: 1,
        assets: portfolio.assets.map((asset) => ({
            id: asset.id,
            name: asset.name,
            currency: asset.currency,
            kind: asset.kind,
            purchaseValue: asset.purchaseValue,
            currentValue: asset.currentValue,
            valuationDate: asset.valuationDate,
            isPrimaryResidence: asset.isPrimaryResidence,
            otherType: asset.other?.type ?? null,
            quantityGrams: asset.other?.quantityGrams ?? null,
        })),
        accounts: portfolio.accounts.map((account) => ({
            id: account.id,
            name: account.name,
            currency: account.currency,
            type: account.type,
            balance: account.balance,
            observedAt: account.observedAt,
            freshness: account.freshness,
            includedInTotals:
                account.currency === currency &&
                !portfolio.liabilities.some(
                    (loan) =>
                        loan.linkedAccountId === account.id &&
                        loan.currency === currency,
                ),
        })),
        holdings: portfolio.holdings.map((holding) => ({
            id: holding.id,
            name: holding.name,
            currency: holding.currency,
            type: holding.type,
            symbol: holding.symbol,
            units: holding.units,
            currentPrice: holding.currentPrice,
            currentValue: fromDecimalUnits(
                decimalUnits(holding.units) *
                    decimalUnits(holding.currentPrice),
                16,
            ),
            priceDate: holding.priceDate,
        })),
        superAccounts: portfolio.superAccounts.map((account) => ({
            id: account.id,
            name: account.name,
            currency: account.currency,
            balance: account.balance,
            balanceDate: account.balanceDate,
        })),
        liabilities: portfolio.liabilities.map((loan) => ({
            id: loan.id,
            name: loan.name,
            currency: loan.currency,
            type: loan.type,
            balance: loan.effectiveBalance,
            startBalance: loan.startBalance,
            interestRate: loan.interestRate,
            repaymentAmount: loan.minimumPayment,
            ...(loan.creditMinimumPercentage != null
                ? {
                      creditMinimumPercentage: loan.creditMinimumPercentage,
                      creditMinimumFloor: loan.creditMinimumFloor ?? null,
                  }
                : {}),
            repaymentFrequency: loan.frequency,
            startDate: loan.startDate ?? null,
            endDate: loan.endDate ?? null,
            nextPaymentDate: loan.nextPaymentDate ?? null,
            rateType: loan.rateType ?? null,
            repaymentType: loan.repaymentType ?? null,
            balanceSource: loan.balanceSource,
            linkedAccountId: loan.linkedAccountId,
            observedAt: loan.bankObservedAt,
        })),
    });
};
