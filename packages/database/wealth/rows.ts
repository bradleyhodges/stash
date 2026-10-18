import type { Tables } from "../types/supabase";

// Keep database projections aligned with the fields used by the shared DTO mappers.
export const PROPERTY_COLUMNS =
    "id,deleted_at,loan1_linked_liability,loan2_linked_liability,loan3_linked_liability,loan4_linked_liability,name,currency,wealth_purchase_value,purchase_value,wealth_current_value,current_value,valuation_date,is_primary_residence,cover_photo_path,address_line_1,address_line_2,address_city,address_state,address_postcode,move_in_date,move_out_date,au_realestate_property_id";
export type PropertyRow = Pick<
    Tables<"property">,
    | "id"
    | "deleted_at"
    | "loan1_linked_liability"
    | "loan2_linked_liability"
    | "loan3_linked_liability"
    | "loan4_linked_liability"
    | "name"
    | "currency"
    | "wealth_purchase_value"
    | "purchase_value"
    | "wealth_current_value"
    | "current_value"
    | "valuation_date"
    | "is_primary_residence"
    | "cover_photo_path"
    | "address_line_1"
    | "address_line_2"
    | "address_city"
    | "address_state"
    | "address_postcode"
    | "move_in_date"
    | "move_out_date"
    | "au_realestate_property_id"
>;

export const VEHICLE_SUMMARY_COLUMNS =
    "id,deleted_at,loan_linked_liability,registration_linked_budget,insurance_linked_budget,servicing_linked_budget,name,currency,wealth_purchase_value,purchase_value,wealth_current_value,current_value,valuation_date,make,model,model_year,build_year,colour,vin,registration_number,registration_state,garaging_state,average_annual_kms,added_value_accessories,condition";
export const VEHICLE_COLUMNS = `${VEHICLE_SUMMARY_COLUMNS},image` as const;
export type VehicleRow = Pick<
    Tables<"vehicle">,
    | "id"
    | "deleted_at"
    | "loan_linked_liability"
    | "registration_linked_budget"
    | "insurance_linked_budget"
    | "servicing_linked_budget"
    | "name"
    | "currency"
    | "wealth_purchase_value"
    | "purchase_value"
    | "wealth_current_value"
    | "current_value"
    | "valuation_date"
    | "make"
    | "model"
    | "model_year"
    | "build_year"
    | "colour"
    | "vin"
    | "registration_number"
    | "registration_state"
    | "garaging_state"
    | "average_annual_kms"
    | "added_value_accessories"
    | "condition"
    | "image"
>;

export const OTHER_ASSET_COLUMNS =
    "id,deleted_at,linked_liability,name,currency,purchase_value,current_value,valuation_date,asset_type,quantity_grams,metal_price_id";
export type OtherAssetRow = Pick<
    Tables<"other_asset">,
    | "id"
    | "deleted_at"
    | "linked_liability"
    | "name"
    | "currency"
    | "purchase_value"
    | "current_value"
    | "valuation_date"
    | "asset_type"
    | "quantity_grams"
    | "metal_price_id"
>;

export const LIABILITY_COLUMNS =
    "id,deleted_at,name,linked_account,current_balance,start_balance,credit_minimum_percentage,wealth_type,type,synced_fields,currency,wealth_start_balance,wealth_interest_rate,interest_rate_annum,start_date,end_date,repayment_type,rate_type,next_payment_date,wealth_minimum_payment,min_payment_amount,credit_minimum_floor,wealth_frequency,min_payment_freq,balance_source";
export type LiabilityRow = Pick<
    Tables<"liability">,
    | "id"
    | "deleted_at"
    | "name"
    | "linked_account"
    | "current_balance"
    | "start_balance"
    | "credit_minimum_percentage"
    | "wealth_type"
    | "type"
    | "synced_fields"
    | "currency"
    | "wealth_start_balance"
    | "wealth_interest_rate"
    | "interest_rate_annum"
    | "start_date"
    | "end_date"
    | "repayment_type"
    | "rate_type"
    | "next_payment_date"
    | "wealth_minimum_payment"
    | "min_payment_amount"
    | "credit_minimum_floor"
    | "wealth_frequency"
    | "min_payment_freq"
    | "balance_source"
>;

export const HOLDING_COLUMNS =
    "id,symbol,name,type,currency,units,current_price,price_date";
export type HoldingRow = Pick<
    Tables<"holding">,
    | "id"
    | "symbol"
    | "name"
    | "type"
    | "currency"
    | "units"
    | "current_price"
    | "price_date"
>;

export const SUPER_ACCOUNT_COLUMNS = "id,name,currency,balance,balance_date";
export type SuperAccountRow = Pick<
    Tables<"super_account">,
    "id" | "name" | "currency" | "balance" | "balance_date"
>;
