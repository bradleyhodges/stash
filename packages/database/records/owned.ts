import "server-only";

import { queryDtoPage, sql } from "../drizzle/query";
import type {
    EmploymentRow,
    RentalRow,
    StripeRow,
} from "../income/projections";
import { DomainError, queryTimeout } from "../query";
import type { DatabaseClient } from "../server";
import type { Tables } from "../types/supabase";
import type {
    HoldingRow,
    LiabilityRow,
    OtherAssetRow,
    PropertyRow,
    SuperAccountRow,
    VehicleRow,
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
        | "additional_dates"
        | "excluded_dates"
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

/** Uses the same response for unavailable, deleted and inaccessible records. */
export const unavailable = (): never => {
    throw new DomainError(
        "This record is unavailable or no longer exists.",
        404,
    );
};

/** The table allowlist is internal; a URL can never select an arbitrary table. */
export const ownedRecord = async <T extends OwnedTable>(
    db: DatabaseClient,
    table: T,
    user: string,
    id: string,
): Promise<OwnedRecords[T]> => {
    // Each explicit projection applies the owner predicate before the row is returned
    const projections = {
        property: sql`select t."id", t."deleted_at", t."loan1_linked_liability", t."loan2_linked_liability", t."loan3_linked_liability", t."loan4_linked_liability", t."name", t."currency", t."wealth_purchase_value", t."purchase_value", t."wealth_current_value", t."current_value", t."valuation_date", t."is_primary_residence", t."cover_photo_path", t."address_line_1", t."address_line_2", t."address_city", t."address_state", t."address_postcode", t."move_in_date", t."move_out_date", t."au_realestate_property_id" from stash."property" t where t."user" = ${user} and t.id = ${id} limit 2`,
        vehicle: sql`select t."id", t."deleted_at", t."loan_linked_liability", t."registration_linked_budget", t."insurance_linked_budget", t."servicing_linked_budget", t."name", t."currency", t."wealth_purchase_value", t."purchase_value", t."wealth_current_value", t."current_value", t."valuation_date", t."make", t."model", t."model_year", t."build_year", t."colour", t."vin", t."registration_number", t."registration_state", t."garaging_state", t."average_annual_kms", t."added_value_accessories", t."condition", t."image" from stash."vehicle" t where t."user" = ${user} and t.id = ${id} limit 2`,
        other_asset: sql`select t."id", t."deleted_at", t."linked_liability", t."name", t."currency", t."purchase_value", t."current_value", t."valuation_date", t."asset_type", t."quantity_grams", t."metal_price_id" from stash."other_asset" t where t."user" = ${user} and t.id = ${id} limit 2`,
        liability: sql`select t."id", t."deleted_at", t."name", t."linked_account", t."current_balance", t."start_balance", t."credit_minimum_percentage", t."wealth_type", t."type", t."synced_fields", t."currency", t."wealth_start_balance", t."wealth_interest_rate", t."interest_rate_annum", t."start_date", t."end_date", t."repayment_type", t."rate_type", t."next_payment_date", t."wealth_minimum_payment", t."min_payment_amount", t."credit_minimum_floor", t."wealth_frequency", t."min_payment_freq", t."balance_source" from stash."liability" t where t."user" = ${user} and t.id = ${id} limit 2`,
        employment: sql`select t."id", t."employer", t."type", t."status", t."start_date", t."resign_date", t."end_date", t."annual_salary", t."net_pay", t."next_pay_date", t."pay_currency", t."pay_frequency", t."pay_day_of_week", t."pay_day_of_month", t."pay_day_of_month_2", t."annual_bonus_amount", t."annual_bonus_percent", t."annual_bonus_pay_frequency", t."au_super_percent", t."au_tax_no_taxfree_threshold", t."linked_pay_account", t."pro_rata_casual_hours", t."pro_rata_casual_unit", t."pro_rata_casual_period", t."au_salary_sacrifice_amount", t."au_salary_sacrifice_frequency", t."au_voluntary_super_amount", t."deleted_at" from stash."employment" t where t."user" = ${user} and t.id = ${id} limit 2`,
        rental_income: sql`select t."id", t."name", t."property_id", t."amount", t."currency", t."frequency", t."start_date", t."end_date", t."next_due", t."linked_account", t."payment_provider", t."payment_start_date", t."deleted_at" from stash."rental_income" t where t."user" = ${user} and t.id = ${id} limit 2`,
        holding: sql`select t."id", t."symbol", t."name", t."type", t."currency", t."units", t."current_price", t."price_date",t.price_source,t.price_observed_at,t.price_fx_date from stash."holding" t where t."user" = ${user} and t.id = ${id} limit 2`,
        budget: sql`select t."id", t."name", t."direction", t."amount", t."currency", t."frequency", t."next_due", t."additional_dates", t."excluded_dates", t."deleted_at" from stash."budget" t where t."user" = ${user} and t.id = ${id} limit 2`,
        budget_allocation: sql`select t."id", t."deleted_at" from stash."budget_allocation" t where t."user" = ${user} and t.id = ${id} limit 2`,
        wealth_goal: sql`select t."id", t."name", t."currency", t."target_amount", t."saved_amount", t."target_date", t."deleted_at" from stash."wealth_goal" t where t."user" = ${user} and t.id = ${id} limit 2`,
        super_account: sql`select t."id", t."name", t."currency", t."balance", t."balance_date" from stash."super_account" t where t."user" = ${user} and t.id = ${id} limit 2`,
        stripe_connection: sql`select t."id", t."remote_id", t."name", t."livemode", t."disabled_at", t."last_success_at", t."last_error_code", t."failure_count", t."next_sync_at", t."lease_until" from stash."stripe_connection" t where t."user" = ${user} and t.id = ${id} limit 2`,
    };

    let row: OwnedRecords[T] | null;
    try {
        const result = await queryDtoPage<OwnedRecords[T]>(
            db,
            projections[table],
            { limit: 2, signal: queryTimeout() },
        );
        if (result.data.length > 1)
            throw new Error("database_expected_unique_row");
        row = result.data[0] ?? null;
    } catch (error) {
        // Treat a malformed database identifier like an unavailable record
        if (
            error &&
            typeof error === "object" &&
            "code" in error &&
            error.code === "22P02"
        )
            unavailable();

        throw error;
    }

    if (!row || ("deleted_at" in row && row.deleted_at)) unavailable();

    return row;
};
