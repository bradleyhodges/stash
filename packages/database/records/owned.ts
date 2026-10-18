import "server-only";
import {
    EMPLOYMENT_COLUMNS,
    type EmploymentRow,
    RENTAL_COLUMNS,
    type RentalRow,
    STRIPE_COLUMNS,
    type StripeRow,
} from "../income/projections";
import { DomainError, queryData, queryTimeout } from "../query";
import type { SupabaseClient } from "../server";
import type { Tables } from "../types/supabase";
import {
    HOLDING_COLUMNS,
    type HoldingRow,
    LIABILITY_COLUMNS,
    type LiabilityRow,
    OTHER_ASSET_COLUMNS,
    type OtherAssetRow,
    PROPERTY_COLUMNS,
    type PropertyRow,
    SUPER_ACCOUNT_COLUMNS,
    type SuperAccountRow,
    VEHICLE_COLUMNS,
    type VehicleRow,
} from "../wealth/rows";

interface OwnedRecords {
    property: PropertyRow;
    vehicle: VehicleRow;
    other_asset: OtherAssetRow;
    liability: LiabilityRow;
    employment: EmploymentRow & Pick<Tables<"employment">, "deleted_at">;
    rental_income: RentalRow & Pick<Tables<"rental_income">, "deleted_at">;
    holding: HoldingRow;
    budget: Pick<
        Tables<"budget">,
        | "id"
        | "name"
        | "direction"
        | "amount"
        | "currency"
        | "frequency"
        | "next_due"
        | "deleted_at"
    >;
    budget_allocation: Pick<Tables<"budget_allocation">, "id" | "deleted_at">;
    wealth_goal: Pick<
        Tables<"wealth_goal">,
        | "id"
        | "name"
        | "currency"
        | "target_amount"
        | "saved_amount"
        | "target_date"
        | "deleted_at"
    >;
    super_account: SuperAccountRow;
    stripe_connection: StripeRow;
}

type OwnedTable = keyof OwnedRecords;

const ownedQueries = {
    property: (db: SupabaseClient) =>
        db.from("property").select(PROPERTY_COLUMNS),
    vehicle: (db: SupabaseClient) => db.from("vehicle").select(VEHICLE_COLUMNS),
    other_asset: (db: SupabaseClient) =>
        db.from("other_asset").select(OTHER_ASSET_COLUMNS),
    liability: (db: SupabaseClient) =>
        db.from("liability").select(LIABILITY_COLUMNS),
    employment: (db: SupabaseClient) =>
        db.from("employment").select(`${EMPLOYMENT_COLUMNS},deleted_at`),
    rental_income: (db: SupabaseClient) =>
        db.from("rental_income").select(`${RENTAL_COLUMNS},deleted_at`),
    holding: (db: SupabaseClient) => db.from("holding").select(HOLDING_COLUMNS),
    budget: (db: SupabaseClient) =>
        db
            .from("budget")
            .select(
                "id,name,direction,amount,currency,frequency,next_due,deleted_at",
            ),
    budget_allocation: (db: SupabaseClient) =>
        db.from("budget_allocation").select("id,deleted_at"),
    wealth_goal: (db: SupabaseClient) =>
        db
            .from("wealth_goal")
            .select(
                "id,name,currency,target_amount,saved_amount,target_date,deleted_at",
            ),
    super_account: (db: SupabaseClient) =>
        db.from("super_account").select(SUPER_ACCOUNT_COLUMNS),
    stripe_connection: (db: SupabaseClient) =>
        db.from("stripe_connection").select(STRIPE_COLUMNS),
};

export function unavailable(): never {
    throw new DomainError(
        "This record is unavailable or no longer exists.",
        404,
    );
}

/** The table allowlist is internal; a URL can never select an arbitrary table. */
export async function ownedRecord<T extends OwnedTable>(
    db: SupabaseClient,
    table: T,
    user: string,
    id: string,
): Promise<OwnedRecords[T]> {
    const result = await ownedQueries[table](db)
        .eq("user", user)
        .eq("id", id)
        .abortSignal(queryTimeout())
        .maybeSingle();
    if (result.error?.code === "22P02") unavailable();
    const row = queryData(result);
    if (!row || ("deleted_at" in row && row.deleted_at)) unavailable();
    return row as OwnedRecords[T];
}
