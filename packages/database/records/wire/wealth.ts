import {
    fromPublicId,
    type ResourceKind,
    toPublicId,
} from "@repo/shared/records/identifiers";
import { recordHref } from "@repo/shared/records/links";
import type {
    Asset,
    AssetInput,
    AssetKind,
    BankAccount,
    Budget,
    Goal,
    Holding,
    Liability,
    LiabilityInput,
    SuperAccount,
    VehicleDetails,
    WealthCommand,
    WealthResult,
    WealthState,
} from "@repo/shared/wealth/types";
import type { WealthSnapshotDetails } from "../../wealth/snapshot-details";

type ConvertId = (kind: ResourceKind, value: string) => string;
const assetKind = (kind: AssetKind) => (kind === "other" ? "asset" : kind);
const nullable = (
    convert: ConvertId,
    kind: ResourceKind,
    value: string | null,
) => (value === null ? null : convert(kind, value));

/** Converts leaf and section identities in the saved wealth snapshot. */
const snapshotDetails = (
    value: WealthSnapshotDetails,
    convert: ConvertId,
): WealthSnapshotDetails => {
    return {
        ...value,
        assets: value.assets.map((row) => ({
            ...row,
            id: convert(assetKind(row.kind), row.id),
        })),
        accounts: value.accounts.map((row) => ({
            ...row,
            id: convert("account", row.id),
        })),
        holdings: value.holdings.map((row) => ({
            ...row,
            id: convert("holding", row.id),
        })),
        superAccounts: value.superAccounts.map((row) => ({
            ...row,
            id: convert("super", row.id),
        })),
        liabilities: value.liabilities.map((row) => ({
            ...row,
            id: convert("liability", row.id),
            linkedAccountId: nullable(convert, "account", row.linkedAccountId),
        })),
    };
};

/** Converts optional vehicle relationships while preserving partial editor inputs. */
const vehicle = <T extends Partial<VehicleDetails>>(
    value: T,
    convert: ConvertId,
): T => {
    return {
        ...value,
        ...(value.registrationBudgetId !== undefined && {
            registrationBudgetId: nullable(
                convert,
                "budget",
                value.registrationBudgetId,
            ),
        }),
        ...(value.insuranceBudgetId !== undefined && {
            insuranceBudgetId: nullable(
                convert,
                "budget",
                value.insuranceBudgetId,
            ),
        }),
        ...(value.servicingBudgetId !== undefined && {
            servicingBudgetId: nullable(
                convert,
                "budget",
                value.servicingBudgetId,
            ),
        }),
    };
};
/** Converts linked assets, liabilities and vehicle budget references in an editor input. */
const assetInput = (value: AssetInput, convert: ConvertId): AssetInput => {
    return {
        ...value,
        ...(value.vehicle && { vehicle: vehicle(value.vehicle, convert) }),
    };
};
/** Converts an editor's linked repayment account reference. */
const liabilityInput = <T extends LiabilityInput>(
    value: T,
    convert: ConvertId,
): T => {
    return {
        ...value,
        linkedAccountId: nullable(convert, "account", value.linkedAccountId),
    };
};
const asset = (value: Asset, convert: ConvertId): Asset => {
    return {
        ...value,
        id: convert(assetKind(value.kind), value.id),
        liabilityIds: value.liabilityIds.map((id) => convert("liability", id)),
        ...(value.vehicle && { vehicle: vehicle(value.vehicle, convert) }),
    };
};
const liability = (value: Liability, convert: ConvertId): Liability => {
    return {
        ...liabilityInput(value, convert),
        id: convert("liability", value.id),
    };
};
export const publicAsset = (value: Asset): Asset => asset(value, toPublicId);

export const publicLiability = (value: Liability): Liability =>
    liability(value, toPublicId);
export const publicBankAccount = (value: BankAccount): BankAccount => ({
    ...value,
    id: toPublicId("account", value.id),
    href: recordHref("account", value.id),
});
export const publicBudget = (value: Budget): Budget => ({
    ...value,
    id: toPublicId("budget", value.id),
    href: recordHref("budget", value.id),
});
export const publicGoal = (value: Goal): Goal => ({
    ...value,
    id: toPublicId("goal", value.id),
    href: recordHref("goal", value.id),
});
export const publicHolding = (value: Holding): Holding => ({
    ...value,
    id: toPublicId("holding", value.id),
    href: recordHref("holding", value.id),
});
export const publicSuperAccount = (value: SuperAccount): SuperAccount => ({
    ...value,
    id: toPublicId("super", value.id),
    href: recordHref("super", value.id),
});

/** Converts wealth workspace records together with their nested references. */
const state = (value: WealthState, convert: ConvertId): WealthState => {
    return {
        ...value,
        assets: value.assets.map((row) => asset(row, convert)),
        liabilities: value.liabilities.map((row) => liability(row, convert)),
        accounts: value.accounts.map((row) => ({
            ...row,
            id: convert("account", row.id),
        })),
        budgets: value.budgets.map((row) => ({
            ...row,
            id: convert("budget", row.id),
        })),
        holdings: value.holdings.map((row) => ({
            ...row,
            id: convert("holding", row.id),
        })),
        trades: value.trades.map((row) => ({
            ...row,
            id: convert("trade", row.id),
            holdingId: convert("holding", row.holdingId),
        })),
        dividends: value.dividends.map((row) => ({
            ...row,
            id: convert("dividend", row.id),
            holdingId: convert("holding", row.holdingId),
        })),
        superAccounts: value.superAccounts.map((row) => ({
            ...row,
            id: convert("super", row.id),
        })),
        superContributions: value.superContributions.map((row) => ({
            ...row,
            id: convert("contribution", row.id),
            accountId: convert("super", row.accountId),
        })),
        goals: value.goals.map((row) => ({
            ...row,
            id: convert("goal", row.id),
        })),
        snapshots: value.snapshots.map((row) => ({
            ...row,
            id: convert("snapshot", row.id),
            ...(row.details
                ? { details: snapshotDetails(row.details, convert) }
                : {}),
        })),
        liabilityPayments: value.liabilityPayments.map((row) => ({
            ...row,
            id: convert("payment", row.id),
            liabilityId: convert("liability", row.liabilityId),
        })),
        valuations: value.valuations.map((row) => ({
            ...row,
            id: convert("valuation", row.id),
            assetId: convert(assetKind(row.kind), row.assetId),
        })),
    };
};
export const publicWealthState = (value: WealthState): WealthState =>
    state(value, toPublicId);

export const privateWealthState = (value: WealthState): WealthState =>
    state(value, fromPublicId);

/** Converts identifiers according to the record and action in the wealth command. */
const command = (value: WealthCommand, convert: ConvertId): WealthCommand => {
    switch (value.action) {
        case "account.nickname":
            return { ...value, id: convert("account", value.id) };
        case "asset.create":
            return {
                ...value,
                asset: assetInput(value.asset, convert),
                finance:
                    value.finance.mode === "existing"
                        ? {
                              ...value.finance,
                              liabilityIds: value.finance.liabilityIds.map(
                                  (id) => convert("liability", id),
                              ),
                          }
                        : value.finance.mode === "new"
                          ? {
                                ...value.finance,
                                liability: liabilityInput(
                                    value.finance.liability,
                                    convert,
                                ),
                            }
                          : value.finance,
            };
        case "asset.update":
            return {
                ...value,
                id: convert(assetKind(value.asset.kind), value.id),
                asset: assetInput(value.asset, convert),
                liabilityIds: value.liabilityIds.map((id) =>
                    convert("liability", id),
                ),
            };
        case "asset.archive":
        case "asset.value":
            return { ...value, id: convert(assetKind(value.kind), value.id) };
        case "liability.create":
            return {
                ...value,
                liability: liabilityInput(value.liability, convert),
            };
        case "liability.update":
            return {
                ...value,
                id: convert("liability", value.id),
                liability: liabilityInput(value.liability, convert),
            };
        case "liability.archive":
        case "liability.payment":
            return { ...value, id: convert("liability", value.id) };
        case "budget.update":
        case "budget.archive":
            return { ...value, id: convert("budget", value.id) };
        case "investment.trade":
            return {
                ...value,
                ...(value.holdingId !== undefined && {
                    holdingId: convert("holding", value.holdingId),
                }),
            };
        case "investment.price":
        case "investment.pricing":
            return { ...value, id: convert("holding", value.id) };
        case "investment.dividend":
            return { ...value, holdingId: convert("holding", value.holdingId) };
        case "super.update":
            return { ...value, id: convert("super", value.id) };
        case "super.contribution":
            return { ...value, accountId: convert("super", value.accountId) };
        case "goal.update":
        case "goal.archive":
            return { ...value, id: convert("goal", value.id) };
        default:
            return value;
    }
};
export const publicWealthCommand = (value: WealthCommand): WealthCommand =>
    command(value, toPublicId);

export const privateWealthCommand = (value: WealthCommand): WealthCommand =>
    command(value, fromPublicId);

/** Returns the public identifier for the resource changed by the command. */
export const publicWealthResult = (
    command: WealthCommand,
    result: WealthResult,
): WealthResult => {
    if (!result.id || command.action === "planning.save")
        return { success: result.success };
    let kind: ResourceKind;
    switch (command.action) {
        case "asset.create":
        case "asset.update":
            kind = assetKind(command.asset.kind);
            break;
        case "asset.archive":
            kind = assetKind(command.kind);
            break;
        case "asset.value":
            kind = "valuation";
            break;
        case "account.nickname":
            kind = "account";
            break;
        case "liability.create":
        case "liability.update":
        case "liability.archive":
            kind = "liability";
            break;
        case "liability.payment":
            kind = "payment";
            break;
        case "budget.create":
        case "budget.update":
        case "budget.archive":
            kind = "budget";
            break;
        case "investment.trade":
            kind = "trade";
            break;
        case "investment.price":
        case "investment.pricing":
            kind = "holding";
            break;
        case "investment.dividend":
            kind = "dividend";
            break;
        case "super.create":
        case "super.update":
            kind = "super";
            break;
        case "super.contribution":
            kind = "contribution";
            break;
        case "goal.create":
        case "goal.update":
        case "goal.archive":
            kind = "goal";
            break;
        case "snapshot.create":
            kind = "snapshot";
            break;
    }

    return { ...result, id: toPublicId(kind, result.id) };
};
