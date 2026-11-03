import {
    snapshotDetailsSchema,
    type WealthSnapshotDetails,
} from "@repo/shared/wealth/snapshot-schema";

export {
    snapshotDetailsSchema,
    type WealthSnapshotDetails,
} from "@repo/shared/wealth/snapshot-schema";

import type {
    Asset,
    BankAccount,
    Holding,
    Liability,
    SuperAccount,
} from "@repo/shared/wealth/types";
import { decimalUnits, fromDecimalUnits } from "../decimal";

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
