import "server-only";

import { type RecordKind, recordHref } from "@repo/shared/records/links";
import type { RecordDetail } from "@repo/shared/records/types";
import type { Budget, Holding } from "@repo/shared/wealth/types";
import { readBudgetPlan } from "../budget/read";
import { createDatabaseClient, type DatabaseClient } from "../server";
import { readBankAccounts } from "../wealth/accounts";
import { readAssetLoanOptions } from "../wealth/asset-options";
import {
    liabilityDto,
    otherAsset,
    propertyAsset,
    vehicleAsset,
} from "../wealth/read";
import { ownedRecord, unavailable } from "./owned";
import { readIncomeRecord } from "./read-income";

/** Direct lookup prevents a valid link depending on the current collection page. */
export const readRecord = async (
    user: string,
    kind: RecordKind,
    id: string,
    client?: DatabaseClient,
): Promise<RecordDetail> => {
    // Reject malformed record identifiers before opening a database connection
    if (
        !id.trim() ||
        id.length > 128 ||
        id === "." ||
        id === ".." ||
        [...id].some((character) => character.charCodeAt(0) < 32)
    )
        unavailable();

    const db = client ?? (await createDatabaseClient());

    // Resolve each fixed record kind through its owner-scoped reader
    switch (kind) {
        case "account": {
            const accounts = await readBankAccounts(user, db, id);
            if (accounts.length !== 1) unavailable();

            return { kind, record: accounts[0] };
        }
        case "property":
        case "vehicle":
        case "asset": {
            const record =
                kind === "property"
                    ? propertyAsset(await ownedRecord(db, "property", user, id))
                    : kind === "vehicle"
                      ? vehicleAsset(await ownedRecord(db, "vehicle", user, id))
                      : otherAsset(
                            await ownedRecord(db, "other_asset", user, id),
                        );

            return {
                kind,
                record,
                liabilities: await readAssetLoanOptions(user, db),
            };
        }
        case "liability": {
            const row = await ownedRecord(db, "liability", user, id);
            const accounts = await readBankAccounts(user, db);

            return { kind, record: liabilityDto(row, accounts), accounts };
        }
        case "employment":
        case "rental":
        case "employer":
        case "stripe":
            return readIncomeRecord(db, user, kind, id);
        case "holding": {
            const row = await ownedRecord(db, "holding", user, id);

            return {
                kind,
                record: {
                    id: row.id,
                    href: recordHref(kind, row.id),
                    name: row.name,
                    symbol: row.symbol,
                    currency: row.currency,
                    type: row.type as Holding["type"],
                    units: row.units,
                    currentPrice: row.current_price,
                    priceDate: row.price_date,
                    priceSource: row.price_source ?? "manual",
                    priceObservedAt: row.price_observed_at ?? null,
                    priceFxDate: row.price_fx_date ?? null,
                },
            };
        }
        case "budget": {
            const row = await ownedRecord(db, "budget", user, id);

            return {
                kind,
                record: {
                    id: row.id,
                    href: recordHref(kind, row.id),
                    name: row.name,
                    direction: row.direction as Budget["direction"],
                    amount: row.amount,
                    currency: row.currency,
                    frequency: row.frequency as Budget["frequency"],
                    nextDue: row.next_due,
                    additionalDates: row.additional_dates,
                    excludedDates: row.excluded_dates,
                },
            };
        }
        case "allocation": {
            await ownedRecord(db, "budget_allocation", user, id);
            const plan = await readBudgetPlan(
                user,
                new Date().toISOString().slice(0, 10),
                db,
            );

            return {
                kind,
                record:
                    plan.allocations.find((a) => a.id === id) ?? unavailable(),
                plan,
            };
        }
        case "goal": {
            const row = await ownedRecord(db, "wealth_goal", user, id);

            return {
                kind,
                record: {
                    id: row.id,
                    href: recordHref(kind, row.id),
                    name: row.name,
                    currency: row.currency,
                    targetAmount: row.target_amount,
                    savedAmount: row.saved_amount,
                    targetDate: row.target_date,
                },
            };
        }
        case "super": {
            const row = await ownedRecord(db, "super_account", user, id);

            return {
                kind,
                record: {
                    id: row.id,
                    href: recordHref(kind, row.id),
                    name: row.name,
                    currency: row.currency,
                    balance: row.balance,
                    balanceDate: row.balance_date,
                },
            };
        }
    }
};
