import type { Tables } from "../types/supabase";

export const EMPLOYER_COLUMNS = "id,legal_name,au_abn,domain,user";
export const EMPLOYMENT_COLUMNS =
    "id,employer,type,status,start_date,resign_date,end_date,annual_salary,net_pay,next_pay_date,pay_currency,pay_frequency,pay_day_of_week,pay_day_of_month,pay_day_of_month_2,annual_bonus_amount,annual_bonus_percent,annual_bonus_pay_frequency,au_super_percent,au_tax_no_taxfree_threshold,linked_pay_account,pro_rata_casual_hours,pro_rata_casual_unit,pro_rata_casual_period,au_salary_sacrifice_amount,au_salary_sacrifice_frequency,au_voluntary_super_amount";
export const RENTAL_COLUMNS =
    "id,name,property_id,amount,currency,frequency,start_date,end_date,next_due,linked_account,payment_provider,payment_start_date";
export const RULE_COLUMNS =
    "id,name,provider,field,metadata_key,match,pattern,connection_id,account_id,target_type,target_id,enabled";
export const STRIPE_COLUMNS =
    "id,remote_id,name,livemode,disabled_at,last_success_at,last_error_code,failure_count,next_sync_at,lease_until";
export const ACCOUNT_COLUMNS =
    "id,name,nickname,currency,institution_name,institution_logo,user_redbark_id,user_redbark!redbark_account_owner_fkey!inner(user)";
export const PROPERTY_COLUMNS = "id,name,currency";
export const RENTAL_PROPERTY_COLUMNS =
    `${RENTAL_COLUMNS},property!rental_income_property_id_fkey!inner(id,name,currency)` as const;

export type EmployerRow = Pick<
    Tables<"employer">,
    "id" | "legal_name" | "au_abn" | "domain" | "user"
>;
export type EmploymentRow = Omit<
    Tables<"employment">,
    "user" | "created_at" | "modified_at" | "deleted_at"
>;
export type RentalRow = Omit<
    Tables<"rental_income">,
    "user" | "created_at" | "deleted_at"
>;
export type RuleRow = Omit<
    Tables<"income_rule">,
    "user" | "created_at" | "deleted_at"
>;
export type StripeRow = Pick<
    Tables<"stripe_connection">,
    | "id"
    | "remote_id"
    | "name"
    | "livemode"
    | "disabled_at"
    | "last_success_at"
    | "last_error_code"
    | "failure_count"
    | "next_sync_at"
    | "lease_until"
>;
export type AccountRow = Pick<
    Tables<"redbark_account">,
    | "id"
    | "name"
    | "nickname"
    | "currency"
    | "institution_name"
    | "institution_logo"
    | "user_redbark_id"
>;
export type PropertyRow = Pick<Tables<"property">, "id" | "name" | "currency">;
