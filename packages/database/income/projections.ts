import type { Tables } from "../types/supabase";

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
