import "server-only";

import type {
    PropertyDetails,
    VehicleDetails,
    WealthCommand,
} from "@repo/shared/wealth/types";
import { decimalUnits } from "../decimal";
import { DomainError } from "../query";
import { requireRow, type Transaction } from "../transaction";
import type { Tables } from "../types/supabase";
import { saveLiability } from "./liabilities";
import { recordMetalAssetValue, resolveOtherAsset } from "./metals/assets";
import { lockMetalValuations } from "./metals/repository";
import {
    invalidatePropertyValuation,
    propertyAutomationColumns,
} from "./property-automation";
import type { WealthWriteOptions } from "./write";

const ASSET_TABLES = {
    property: "stash.property",
    vehicle: "stash.vehicle",
    other: "stash.other_asset",
};

const VEHICLE_COLUMNS = {
    make: "make",
    model: "model",
    modelYear: "model_year",
    buildYear: "build_year",
    colour: "colour",
    vin: "vin",
    registrationNumber: "registration_number",
    registrationState: "registration_state",
    garagingState: "garaging_state",
    averageAnnualKms: "average_annual_kms",
    addedValueAccessories: "added_value_accessories",
    condition: "condition",
    registrationBudgetId: "registration_linked_budget",
    insuranceBudgetId: "insurance_linked_budget",
    servicingBudgetId: "servicing_linked_budget",
    image: "image",
} satisfies Record<keyof VehicleDetails, keyof Tables<"vehicle">>;
const PROPERTY_COLUMNS = {
    addressLine1: "address_line_1",
    addressLine2: "address_line_2",
    addressCity: "address_city",
    addressState: "address_state",
    addressPostcode: "address_postcode",
    moveInDate: "move_in_date",
    moveOutDate: "move_out_date",
    realestatePropertyId: "au_realestate_property_id",
} satisfies Record<
    keyof Omit<
        PropertyDetails,
        "countryCode" | "automaticValuation" | "valuationSync"
    >,
    keyof Tables<"property">
>;

/** Keep omitted fields intact for older callers; only explicit null clears a stored value. */
const detailColumns = <T extends object>(
    data: Partial<T> | undefined,
    mapping: Record<keyof T, string>,
): Record<string, string | number | null> => {
    const values: Record<string, string | number | null> = {};
    if (!data) return values;

    for (const key of Object.keys(mapping) as (keyof T)[]) {
        const value: unknown = data[key];
        if (
            value === null ||
            typeof value === "string" ||
            typeof value === "number"
        )
            values[mapping[key]] = value;
    }

    return values;
};

type AssetCommand = Extract<WealthCommand, { action: `asset.${string}` }>;

/** Asset and inline loan changes are one atomic operation, including the opening valuation. */
export const writeAsset = async (
    sql: Transaction,
    user: string,
    command: AssetCommand,
    options: WealthWriteOptions = {},
): Promise<string> => {
    const kind = "asset" in command ? command.asset.kind : command.kind;
    if (kind === "other") await lockMetalValuations(sql);

    // Keep dynamic table names within the fixed set of supported asset kinds
    const table = ASSET_TABLES[kind];
    let old:
        | { currency: string; value: string; valuation_date: string | null }
        | undefined;
    if (command.action !== "asset.create")
        old = requireRow(
            await sql<
                {
                    currency: string;
                    value: string;
                    valuation_date: string | null;
                }[]
            >`select currency,${kind === "other" ? sql`current_value` : sql`coalesce(wealth_current_value,current_value::numeric)`} as value,valuation_date from ${sql(table)} where id=${command.id} and "user"=${user} and deleted_at is null for update`,
        );

    if (command.action === "asset.archive") {
        if (kind === "property")
            await invalidatePropertyValuation(sql, user, command.id);
        return requireRow(
            await sql<
                { id: string }[]
            >`update ${sql(table)} set deleted_at=now() where id=${command.id} and "user"=${user} returning id`,
        ).id;
    }

    if (command.action === "asset.value") {
        if (kind === "property")
            await invalidatePropertyValuation(
                sql,
                user,
                command.id,
                command.date,
            );

        if (kind === "other") {
            const [tracked] =
                await sql`select id from stash.other_asset where id=${command.id} and "user"=${user} and metal_price_id is not null`;
            if (tracked)
                throw new DomainError(
                    "This metal's value is tracked automatically; edit the quantity instead",
                );
        }
        if (old?.valuation_date && command.date < old.valuation_date)
            throw new DomainError(
                "Valuation date precedes the current valuation",
            );

        // Record the history entry and update the current valuation atomically
        const row = requireRow(
            await sql<
                { id: string }[]
            >`insert into stash.asset_valuation ${sql({ user, asset_id: command.id, kind, value: command.value, date: command.date })} returning id`,
        );
        await sql`update ${sql(table)} set ${sql(kind === "other" ? "current_value" : "wealth_current_value")}=${command.value},valuation_date=${command.date} where id=${command.id} and "user"=${user}`;

        return row.id;
    }

    const data = command.asset;
    const automationColumns =
        kind === "property"
            ? await propertyAutomationColumns(sql, user, command, options)
            : {};
    const other =
        kind === "other"
            ? await resolveOtherAsset(
                  sql,
                  user,
                  data,
                  command.action === "asset.update" ? command.id : undefined,
              )
            : null;

    // Validate the vehicle's linked expense budgets in its original currency
    if (kind === "vehicle" && data.vehicle) {
        const ids = [
            ...new Set(
                [
                    data.vehicle.registrationBudgetId,
                    data.vehicle.insuranceBudgetId,
                    data.vehicle.servicingBudgetId,
                ].filter((id): id is string => Boolean(id)),
            ),
        ];
        if (ids.length) {
            const budgets =
                await sql`select id from stash.budget where "user"=${user} and id in ${sql(ids)} and deleted_at is null and direction='expense' and currency=${data.currency}`;
            if (budgets.length !== ids.length)
                throw new DomainError(
                    "Choose an active expense budget in the vehicle's currency",
                );
        }
    }

    if (kind === "property" && data.property) {
        // Resolve omitted dates from the stored property before checking the occupancy period
        const previous =
            command.action === "asset.update"
                ? requireRow(
                      await sql<
                          {
                              move_in_date: string | null;
                              move_out_date: string | null;
                          }[]
                      >`select move_in_date,move_out_date from stash.property where id=${command.id} and "user"=${user}`,
                  )
                : null;
        const moveIn =
            data.property.moveInDate === undefined
                ? previous?.move_in_date
                : data.property.moveInDate;
        const moveOut =
            data.property.moveOutDate === undefined
                ? previous?.move_out_date
                : data.property.moveOutDate;
        if (moveIn && moveOut && moveOut < moveIn)
            throw new DomainError(
                "Move-out date must be on or after move-in date",
            );
    }

    let links: string[] = [];
    if (command.action === "asset.update") {
        // Keep existing history valid when updating the asset's ordinary details
        const history =
            await sql`select id from stash.asset_valuation where "user"=${user} and kind=${kind} and asset_id=${command.id} limit 1`;
        if (
            old &&
            history.length &&
            (old.currency !== data.currency ||
                (!other?.automatic &&
                    (decimalUnits(old.value) !==
                        decimalUnits(data.currentValue) ||
                        old.valuation_date !== data.valuationDate)))
        )
            throw new DomainError(
                "Recorded values and currency cannot change; add a valuation instead",
            );
        links = command.liabilityIds;
    } else if (command.finance.mode === "existing")
        links = command.finance.liabilityIds;
    else if (command.finance.mode === "new")
        links = [await saveLiability(sql, user, command.finance.liability)];

    if (
        links.length > (kind === "property" ? 4 : 1) ||
        new Set(links).size !== links.length
    )
        throw new DomainError("Too many linked liabilities");
    if (links.length) {
        const valid = await sql<
            { id: string }[]
        >`select id from stash.liability where "user"=${user} and id in ${sql(links)} and deleted_at is null and currency=${data.currency}`;
        if (valid.length !== links.length)
            throw new DomainError(
                "Linked record is unavailable or uses another currency",
            );
    }

    const common = {
        name: data.name,
        currency: data.currency,
        valuation_date: other?.valuationDate ?? data.valuationDate,
        ...(kind === "vehicle"
            ? detailColumns(data.vehicle, VEHICLE_COLUMNS)
            : kind === "property"
              ? detailColumns<
                    Omit<
                        PropertyDetails,
                        "countryCode" | "automaticValuation" | "valuationSync"
                    >
                >(data.property, PROPERTY_COLUMNS)
              : {}),
        ...automationColumns,
    };
    const values =
        kind === "other"
            ? {
                  ...common,
                  purchase_value: data.purchaseValue,
                  current_value: other?.currentValue ?? data.currentValue,
                  ...other?.columns,
                  linked_liability: links[0] ?? null,
              }
            : {
                  ...common,
                  wealth_purchase_value: data.purchaseValue,
                  wealth_current_value: data.currentValue,
                  ...(kind === "property"
                      ? {
                            is_primary_residence: data.isPrimaryResidence,
                            loan1_linked_liability: links[0] ?? null,
                            loan2_linked_liability: links[1] ?? null,
                            loan3_linked_liability: links[2] ?? null,
                            loan4_linked_liability: links[3] ?? null,
                        }
                      : { loan_linked_liability: links[0] ?? null }),
              };

    if (command.action === "asset.update") {
        const updated = requireRow(
            await sql<
                { id: string }[]
            >`update ${sql(table)} set ${sql(values)} where id=${command.id} and "user"=${user} returning id`,
        ).id;
        if (other) await recordMetalAssetValue(sql, user, updated, other);

        return updated;
    }

    const row = requireRow(
        await sql<
            { id: string }[]
        >`insert into ${sql(table)} ${sql({ ...values, user, purchase_value: data.purchaseValue, current_value: other?.currentValue ?? data.currentValue })} returning id`,
    );

    // A new asset records the automatic metal valuation or the supplied opening value
    if (other?.automatic) await recordMetalAssetValue(sql, user, row.id, other);
    else if (data.valuationDate)
        await sql`insert into stash.asset_valuation ${sql({ user, asset_id: row.id, kind, value: data.currentValue, date: data.valuationDate })}`;

    return row.id;
};
