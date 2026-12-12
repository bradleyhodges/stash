export type Json =
    | string
    | number
    | boolean
    | null
    | { [key: string]: Json | undefined }
    | Json[];

export interface Database {
    // Allows to automatically instantiate createClient with right options
    // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
    __InternalSupabase: {
        PostgrestVersion: "14.18";
    };
    public: {
        Tables: {
            Account: {
                Row: {
                    access_token: string | null;
                    createdAt: string;
                    expires_at: number | null;
                    id_token: string | null;
                    provider: string;
                    providerAccountId: string;
                    refresh_token: string | null;
                    scope: string | null;
                    session_state: string | null;
                    token_type: string | null;
                    type: string;
                    updatedAt: string;
                    userId: string;
                };
                Insert: {
                    access_token?: string | null;
                    createdAt?: string;
                    expires_at?: number | null;
                    id_token?: string | null;
                    provider: string;
                    providerAccountId: string;
                    refresh_token?: string | null;
                    scope?: string | null;
                    session_state?: string | null;
                    token_type?: string | null;
                    type: string;
                    updatedAt?: string;
                    userId: string;
                };
                Update: {
                    access_token?: string | null;
                    createdAt?: string;
                    expires_at?: number | null;
                    id_token?: string | null;
                    provider?: string;
                    providerAccountId?: string;
                    refresh_token?: string | null;
                    scope?: string | null;
                    session_state?: string | null;
                    token_type?: string | null;
                    type?: string;
                    updatedAt?: string;
                    userId?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "Account_userId_fkey";
                        columns: ["userId"];
                        isOneToOne: false;
                        referencedRelation: "User";
                        referencedColumns: ["id"];
                    },
                ];
            };
            application_audit: {
                Row: {
                    action: string;
                    actor: string | null;
                    created_at: string;
                    id: string;
                    target: string | null;
                };
                Insert: {
                    action: string;
                    actor?: string | null;
                    created_at?: string;
                    id?: string;
                    target?: string | null;
                };
                Update: {
                    action?: string;
                    actor?: string | null;
                    created_at?: string;
                    id?: string;
                    target?: string | null;
                };
                Relationships: [
                    {
                        foreignKeyName: "application_audit_actor_fkey";
                        columns: ["actor"];
                        isOneToOne: false;
                        referencedRelation: "User";
                        referencedColumns: ["id"];
                    },
                ];
            };
            asset_valuation: {
                Row: {
                    asset_id: string;
                    created_at: string;
                    date: string;
                    id: string;
                    kind: string;
                    metal_price_id: string | null;
                    quantity_grams: number | null;
                    user: string;
                    value: number;
                };
                Insert: {
                    asset_id: string;
                    created_at?: string;
                    date: string;
                    id?: string;
                    kind: string;
                    metal_price_id?: string | null;
                    quantity_grams?: number | null;
                    user: string;
                    value: number;
                };
                Update: {
                    asset_id?: string;
                    created_at?: string;
                    date?: string;
                    id?: string;
                    kind?: string;
                    metal_price_id?: string | null;
                    quantity_grams?: number | null;
                    user?: string;
                    value?: number;
                };
                Relationships: [
                    {
                        foreignKeyName: "asset_valuation_metal_price_id_fkey";
                        columns: ["metal_price_id"];
                        isOneToOne: false;
                        referencedRelation: "precious_metal_price";
                        referencedColumns: ["id"];
                    },
                    {
                        foreignKeyName: "asset_valuation_user_fkey";
                        columns: ["user"];
                        isOneToOne: false;
                        referencedRelation: "User";
                        referencedColumns: ["id"];
                    },
                ];
            };
            Authenticator: {
                Row: {
                    counter: number;
                    credentialBackedUp: boolean;
                    credentialDeviceType: string;
                    credentialID: string;
                    credentialPublicKey: string;
                    providerAccountId: string;
                    transports: string | null;
                    userId: string;
                };
                Insert: {
                    counter: number;
                    credentialBackedUp: boolean;
                    credentialDeviceType: string;
                    credentialID: string;
                    credentialPublicKey: string;
                    providerAccountId: string;
                    transports?: string | null;
                    userId: string;
                };
                Update: {
                    counter?: number;
                    credentialBackedUp?: boolean;
                    credentialDeviceType?: string;
                    credentialID?: string;
                    credentialPublicKey?: string;
                    providerAccountId?: string;
                    transports?: string | null;
                    userId?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "Authenticator_userId_fkey";
                        columns: ["userId"];
                        isOneToOne: false;
                        referencedRelation: "User";
                        referencedColumns: ["id"];
                    },
                ];
            };
            budget: {
                Row: {
                    amount: number;
                    created_at: string;
                    currency: string;
                    deleted_at: string | null;
                    direction: string;
                    frequency: string;
                    id: string;
                    name: string;
                    next_due: string;
                    additional_dates: string[];
                    excluded_dates: string[];
                    user: string;
                };
                Insert: {
                    amount: number;
                    created_at?: string;
                    currency?: string;
                    deleted_at?: string | null;
                    direction: string;
                    frequency: string;
                    id?: string;
                    name: string;
                    next_due: string;
                    additional_dates?: string[];
                    excluded_dates?: string[];
                    user: string;
                };
                Update: {
                    amount?: number;
                    created_at?: string;
                    currency?: string;
                    deleted_at?: string | null;
                    direction?: string;
                    frequency?: string;
                    id?: string;
                    name?: string;
                    next_due?: string;
                    additional_dates?: string[];
                    excluded_dates?: string[];
                    user?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "budget_user_fkey";
                        columns: ["user"];
                        isOneToOne: false;
                        referencedRelation: "User";
                        referencedColumns: ["id"];
                    },
                ];
            };
            budget_allocation: {
                Row: {
                    account_id: string | null;
                    amount: number;
                    currency: string;
                    deleted_at: string | null;
                    enabled: boolean;
                    goal_id: string | null;
                    id: string;
                    mode: string;
                    name: string;
                    preset: string;
                    updated_at: string;
                    user: string;
                };
                Insert: {
                    account_id?: string | null;
                    amount: number;
                    currency?: string;
                    deleted_at?: string | null;
                    enabled?: boolean;
                    goal_id?: string | null;
                    id?: string;
                    mode: string;
                    name: string;
                    preset: string;
                    updated_at?: string;
                    user: string;
                };
                Update: {
                    account_id?: string | null;
                    amount?: number;
                    currency?: string;
                    deleted_at?: string | null;
                    enabled?: boolean;
                    goal_id?: string | null;
                    id?: string;
                    mode?: string;
                    name?: string;
                    preset?: string;
                    updated_at?: string;
                    user?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "budget_allocation_account_id_fkey";
                        columns: ["user", "account_id"];
                        isOneToOne: false;
                        referencedRelation: "bank_account_dto";
                        referencedColumns: ["user", "id"];
                    },
                    {
                        foreignKeyName: "budget_allocation_account_id_fkey";
                        columns: ["user", "account_id"];
                        isOneToOne: false;
                        referencedRelation: "income_account_dto";
                        referencedColumns: ["user", "id"];
                    },
                    {
                        foreignKeyName: "budget_allocation_account_id_fkey";
                        columns: ["user", "account_id"];
                        isOneToOne: false;
                        referencedRelation: "redbark_account";
                        referencedColumns: ["user", "id"];
                    },
                    {
                        foreignKeyName: "budget_allocation_goal_id_fkey";
                        columns: ["user", "goal_id"];
                        isOneToOne: false;
                        referencedRelation: "wealth_goal";
                        referencedColumns: ["user", "id"];
                    },
                    {
                        foreignKeyName: "budget_allocation_goal_id_fkey";
                        columns: ["user", "goal_id"];
                        isOneToOne: false;
                        referencedRelation: "wealth_goal_dto";
                        referencedColumns: ["user", "id"];
                    },
                    {
                        foreignKeyName: "budget_allocation_user_fkey";
                        columns: ["user"];
                        isOneToOne: false;
                        referencedRelation: "User";
                        referencedColumns: ["id"];
                    },
                ];
            };
            budget_assignment: {
                Row: {
                    account_id: string | null;
                    category: string;
                    description: string;
                    extra_monthly_payment: number;
                    funding_source_key: string | null;
                    id: string;
                    merchant: string;
                    notify_upcoming_payments: boolean;
                    payee_id: string | null;
                    priority: string;
                    show_in_bills_calendar: boolean;
                    source_key: string;
                    tags: string[];
                    updated_at: string;
                    user: string;
                };
                Insert: {
                    account_id?: string | null;
                    category: string;
                    description?: string;
                    extra_monthly_payment?: number;
                    funding_source_key?: string | null;
                    id?: string;
                    merchant?: string;
                    notify_upcoming_payments?: boolean;
                    payee_id?: string | null;
                    priority?: string;
                    show_in_bills_calendar?: boolean;
                    source_key: string;
                    tags?: string[];
                    updated_at?: string;
                    user: string;
                };
                Update: {
                    account_id?: string | null;
                    category?: string;
                    description?: string;
                    extra_monthly_payment?: number;
                    funding_source_key?: string | null;
                    id?: string;
                    merchant?: string;
                    notify_upcoming_payments?: boolean;
                    payee_id?: string | null;
                    priority?: string;
                    show_in_bills_calendar?: boolean;
                    source_key?: string;
                    tags?: string[];
                    updated_at?: string;
                    user?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "budget_assignment_account_id_fkey";
                        columns: ["user", "account_id"];
                        isOneToOne: false;
                        referencedRelation: "bank_account_dto";
                        referencedColumns: ["user", "id"];
                    },
                    {
                        foreignKeyName: "budget_assignment_account_id_fkey";
                        columns: ["user", "account_id"];
                        isOneToOne: false;
                        referencedRelation: "income_account_dto";
                        referencedColumns: ["user", "id"];
                    },
                    {
                        foreignKeyName: "budget_assignment_account_id_fkey";
                        columns: ["user", "account_id"];
                        isOneToOne: false;
                        referencedRelation: "redbark_account";
                        referencedColumns: ["user", "id"];
                    },
                    {
                        foreignKeyName: "budget_assignment_payee_owner";
                        columns: ["user", "payee_id"];
                        isOneToOne: false;
                        referencedRelation: "payee";
                        referencedColumns: ["user", "id"];
                    },
                    {
                        foreignKeyName: "budget_assignment_user_fkey";
                        columns: ["user"];
                        isOneToOne: false;
                        referencedRelation: "User";
                        referencedColumns: ["id"];
                    },
                ];
            };
            budget_editor_state: {
                Row: {
                    category_order: string[];
                    item_order: string[];
                    payday_source: string;
                    revision: string;
                    show_category_totals: boolean;
                    show_cents: boolean;
                    updated_at: string;
                    user: string;
                    visible_columns: string[];
                };
                Insert: {
                    category_order?: string[];
                    item_order?: string[];
                    payday_source?: string;
                    revision?: string;
                    show_category_totals?: boolean;
                    show_cents?: boolean;
                    updated_at?: string;
                    user: string;
                    visible_columns?: string[];
                };
                Update: {
                    category_order?: string[];
                    item_order?: string[];
                    payday_source?: string;
                    revision?: string;
                    show_category_totals?: boolean;
                    show_cents?: boolean;
                    updated_at?: string;
                    user?: string;
                    visible_columns?: string[];
                };
                Relationships: [
                    {
                        foreignKeyName: "budget_editor_state_user_fkey";
                        columns: ["user"];
                        isOneToOne: true;
                        referencedRelation: "User";
                        referencedColumns: ["id"];
                    },
                ];
            };
            budget_matching_rule: {
                Row: {
                    conditions: Json;
                    created_at: string;
                    currency: string;
                    enabled: boolean;
                    id: string;
                    name: string;
                    seed_transactions: Json;
                    source_key: string;
                    updated_at: string;
                    user: string;
                };
                Insert: {
                    conditions: Json;
                    created_at?: string;
                    currency: string;
                    enabled?: boolean;
                    id?: string;
                    name: string;
                    seed_transactions?: Json;
                    source_key: string;
                    updated_at?: string;
                    user: string;
                };
                Update: {
                    conditions?: Json;
                    created_at?: string;
                    currency?: string;
                    enabled?: boolean;
                    id?: string;
                    name?: string;
                    seed_transactions?: Json;
                    source_key?: string;
                    updated_at?: string;
                    user?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "budget_matching_rule_user_fkey";
                        columns: ["user"];
                        isOneToOne: false;
                        referencedRelation: "User";
                        referencedColumns: ["id"];
                    },
                ];
            };
            dividend: {
                Row: {
                    amount: number;
                    created_at: string;
                    date: string;
                    franking: number;
                    holding_id: string;
                    id: string;
                    user: string;
                    withheld: number;
                };
                Insert: {
                    amount: number;
                    created_at?: string;
                    date: string;
                    franking: number;
                    holding_id: string;
                    id?: string;
                    user: string;
                    withheld: number;
                };
                Update: {
                    amount?: number;
                    created_at?: string;
                    date?: string;
                    franking?: number;
                    holding_id?: string;
                    id?: string;
                    user?: string;
                    withheld?: number;
                };
                Relationships: [
                    {
                        foreignKeyName: "dividend_user_fkey";
                        columns: ["user"];
                        isOneToOne: false;
                        referencedRelation: "User";
                        referencedColumns: ["id"];
                    },
                    {
                        foreignKeyName: "dividend_user_holding_id_fkey";
                        columns: ["user", "holding_id"];
                        isOneToOne: false;
                        referencedRelation: "holding";
                        referencedColumns: ["user", "id"];
                    },
                    {
                        foreignKeyName: "dividend_user_holding_id_fkey";
                        columns: ["user", "holding_id"];
                        isOneToOne: false;
                        referencedRelation: "holding_dto";
                        referencedColumns: ["user", "id"];
                    },
                ];
            };
            employer: {
                Row: {
                    au_abn: string | null;
                    created_at: string;
                    deleted_at: string | null;
                    domain: string | null;
                    id: string;
                    legal_name: string | null;
                    modified_at: string | null;
                    user: string | null;
                };
                Insert: {
                    au_abn?: string | null;
                    created_at?: string;
                    deleted_at?: string | null;
                    domain?: string | null;
                    id?: string;
                    legal_name?: string | null;
                    modified_at?: string | null;
                    user?: string | null;
                };
                Update: {
                    au_abn?: string | null;
                    created_at?: string;
                    deleted_at?: string | null;
                    domain?: string | null;
                    id?: string;
                    legal_name?: string | null;
                    modified_at?: string | null;
                    user?: string | null;
                };
                Relationships: [
                    {
                        foreignKeyName: "employer_user_fkey";
                        columns: ["user"];
                        isOneToOne: false;
                        referencedRelation: "User";
                        referencedColumns: ["id"];
                    },
                ];
            };
            employment: {
                Row: {
                    annual_bonus_amount: number | null;
                    annual_bonus_pay_frequency:
                        | Database["public"]["Enums"]["money_frequency"]
                        | null;
                    annual_bonus_percent: number | null;
                    annual_salary: number | null;
                    au_salary_sacrifice_amount: number | null;
                    au_salary_sacrifice_frequency:
                        | Database["public"]["Enums"]["salary_frequency"]
                        | null;
                    au_voluntary_super_amount: number | null;
                    pro_rata_casual_hours: number | null;
                    pro_rata_casual_unit: string | null;
                    pro_rata_casual_period: string | null;
                    au_super_percent: number | null;
                    au_tax_no_taxfree_threshold: boolean;
                    created_at: string;
                    deleted_at: string | null;
                    employer: string | null;
                    end_date: string | null;
                    id: string;
                    linked_pay_account: string | null;
                    modified_at: string | null;
                    net_pay: number | null;
                    next_pay_date: string | null;
                    pay_currency: string;
                    pay_day_of_month: number | null;
                    pay_day_of_month_2: number | null;
                    pay_day_of_week: number | null;
                    pay_frequency: Database["public"]["Enums"]["salary_frequency"];
                    resign_date: string | null;
                    start_date: string;
                    status: Database["public"]["Enums"]["employment_status"];
                    type: Database["public"]["Enums"]["employment_type"];
                    user: string;
                };
                Insert: {
                    annual_bonus_amount?: number | null;
                    annual_bonus_pay_frequency?:
                        | Database["public"]["Enums"]["money_frequency"]
                        | null;
                    annual_bonus_percent?: number | null;
                    annual_salary?: number | null;
                    au_salary_sacrifice_amount?: number | null;
                    au_salary_sacrifice_frequency?:
                        | Database["public"]["Enums"]["salary_frequency"]
                        | null;
                    au_voluntary_super_amount?: number | null;
                    pro_rata_casual_hours?: number | null;
                    pro_rata_casual_unit?: string | null;
                    pro_rata_casual_period?: string | null;
                    au_super_percent?: number | null;
                    au_tax_no_taxfree_threshold?: boolean;
                    created_at?: string;
                    deleted_at?: string | null;
                    employer?: string | null;
                    end_date?: string | null;
                    id?: string;
                    linked_pay_account?: string | null;
                    modified_at?: string | null;
                    net_pay?: number | null;
                    next_pay_date?: string | null;
                    pay_currency?: string;
                    pay_day_of_month?: number | null;
                    pay_day_of_month_2?: number | null;
                    pay_day_of_week?: number | null;
                    pay_frequency: Database["public"]["Enums"]["salary_frequency"];
                    resign_date?: string | null;
                    start_date: string;
                    status: Database["public"]["Enums"]["employment_status"];
                    type: Database["public"]["Enums"]["employment_type"];
                    user: string;
                };
                Update: {
                    annual_bonus_amount?: number | null;
                    annual_bonus_pay_frequency?:
                        | Database["public"]["Enums"]["money_frequency"]
                        | null;
                    annual_bonus_percent?: number | null;
                    annual_salary?: number | null;
                    au_salary_sacrifice_amount?: number | null;
                    au_salary_sacrifice_frequency?:
                        | Database["public"]["Enums"]["salary_frequency"]
                        | null;
                    au_voluntary_super_amount?: number | null;
                    pro_rata_casual_hours?: number | null;
                    pro_rata_casual_unit?: string | null;
                    pro_rata_casual_period?: string | null;
                    au_super_percent?: number | null;
                    au_tax_no_taxfree_threshold?: boolean;
                    created_at?: string;
                    deleted_at?: string | null;
                    employer?: string | null;
                    end_date?: string | null;
                    id?: string;
                    linked_pay_account?: string | null;
                    modified_at?: string | null;
                    net_pay?: number | null;
                    next_pay_date?: string | null;
                    pay_currency?: string;
                    pay_day_of_month?: number | null;
                    pay_day_of_month_2?: number | null;
                    pay_day_of_week?: number | null;
                    pay_frequency?: Database["public"]["Enums"]["salary_frequency"];
                    resign_date?: string | null;
                    start_date?: string;
                    status?: Database["public"]["Enums"]["employment_status"];
                    type?: Database["public"]["Enums"]["employment_type"];
                    user?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "employment_employer_fkey";
                        columns: ["employer"];
                        isOneToOne: false;
                        referencedRelation: "employer";
                        referencedColumns: ["id"];
                    },
                    {
                        foreignKeyName: "employment_linked_pay_account_fkey";
                        columns: ["user", "linked_pay_account"];
                        isOneToOne: false;
                        referencedRelation: "bank_account_dto";
                        referencedColumns: ["user", "id"];
                    },
                    {
                        foreignKeyName: "employment_linked_pay_account_fkey";
                        columns: ["user", "linked_pay_account"];
                        isOneToOne: false;
                        referencedRelation: "income_account_dto";
                        referencedColumns: ["user", "id"];
                    },
                    {
                        foreignKeyName: "employment_linked_pay_account_fkey";
                        columns: ["user", "linked_pay_account"];
                        isOneToOne: false;
                        referencedRelation: "redbark_account";
                        referencedColumns: ["user", "id"];
                    },
                    {
                        foreignKeyName: "employment_user_fkey";
                        columns: ["user"];
                        isOneToOne: false;
                        referencedRelation: "User";
                        referencedColumns: ["id"];
                    },
                ];
            };
            holding: {
                Row: {
                    created_at: string;
                    currency: string;
                    current_price: number;
                    id: string;
                    name: string;
                    price_date: string | null;
                    symbol: string;
                    type: string;
                    units: number;
                    user: string;
                };
                Insert: {
                    created_at?: string;
                    currency?: string;
                    current_price: number;
                    id?: string;
                    name: string;
                    price_date?: string | null;
                    symbol: string;
                    type: string;
                    units?: number;
                    user: string;
                };
                Update: {
                    created_at?: string;
                    currency?: string;
                    current_price?: number;
                    id?: string;
                    name?: string;
                    price_date?: string | null;
                    symbol?: string;
                    type?: string;
                    units?: number;
                    user?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "holding_user_fkey";
                        columns: ["user"];
                        isOneToOne: false;
                        referencedRelation: "User";
                        referencedColumns: ["id"];
                    },
                ];
            };
            income_assignment: {
                Row: {
                    account_id: string;
                    connection_id: string;
                    id: string;
                    provider: string;
                    target_id: string | null;
                    target_type: string;
                    transaction_id: string;
                    updated_at: string;
                    user: string;
                };
                Insert: {
                    account_id?: string;
                    connection_id: string;
                    id?: string;
                    provider: string;
                    target_id?: string | null;
                    target_type: string;
                    transaction_id: string;
                    updated_at?: string;
                    user: string;
                };
                Update: {
                    account_id?: string;
                    connection_id?: string;
                    id?: string;
                    provider?: string;
                    target_id?: string | null;
                    target_type?: string;
                    transaction_id?: string;
                    updated_at?: string;
                    user?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "income_assignment_user_fkey";
                        columns: ["user"];
                        isOneToOne: false;
                        referencedRelation: "User";
                        referencedColumns: ["id"];
                    },
                ];
            };
            income_request: {
                Row: {
                    command: Json;
                    created_at: string;
                    request_id: string;
                    result: Json;
                    user: string;
                };
                Insert: {
                    command: Json;
                    created_at?: string;
                    request_id: string;
                    result: Json;
                    user: string;
                };
                Update: {
                    command?: Json;
                    created_at?: string;
                    request_id?: string;
                    result?: Json;
                    user?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "income_request_user_fkey";
                        columns: ["user"];
                        isOneToOne: false;
                        referencedRelation: "User";
                        referencedColumns: ["id"];
                    },
                ];
            };
            income_rule: {
                Row: {
                    account_id: string | null;
                    connection_id: string | null;
                    created_at: string;
                    deleted_at: string | null;
                    enabled: boolean;
                    field: string;
                    id: string;
                    match: string;
                    metadata_key: string | null;
                    name: string;
                    pattern: string;
                    provider: string;
                    target_id: string | null;
                    target_type: string;
                    user: string;
                };
                Insert: {
                    account_id?: string | null;
                    connection_id?: string | null;
                    created_at?: string;
                    deleted_at?: string | null;
                    enabled?: boolean;
                    field: string;
                    id?: string;
                    match: string;
                    metadata_key?: string | null;
                    name: string;
                    pattern: string;
                    provider: string;
                    target_id?: string | null;
                    target_type: string;
                    user: string;
                };
                Update: {
                    account_id?: string | null;
                    connection_id?: string | null;
                    created_at?: string;
                    deleted_at?: string | null;
                    enabled?: boolean;
                    field?: string;
                    id?: string;
                    match?: string;
                    metadata_key?: string | null;
                    name?: string;
                    pattern?: string;
                    provider?: string;
                    target_id?: string | null;
                    target_type?: string;
                    user?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "income_rule_user_fkey";
                        columns: ["user"];
                        isOneToOne: false;
                        referencedRelation: "User";
                        referencedColumns: ["id"];
                    },
                ];
            };
            instance_config: {
                Row: {
                    singleton: boolean;
                    country: string;
                    region: string;
                    is_setup_complete: boolean | null;
                    updated_at: string;
                    currency: string;
                    stash_api_key: string | null;
                    is_stash_api_enabled: boolean;
                    is_redbark_api_enabled: boolean;
                    is_coinmarketcap_api_enabled: boolean;
                    is_brandfetch_api_enabled: boolean;
                    is_goldapi_api_enabled: boolean;
                    is_openai_api_enabled: boolean;
                    is_stripe_api_enabled: boolean;
                    redbark_api_key: string | null;
                    coinmarketcap_api_key: string | null;
                    brandfetch_api_key: string | null;
                    brandfetch_client_id: string | null;
                    goldapi_api_key: string | null;
                    openai_api_key: string | null;
                    stash_pro_product_key: string | null;
                    timezone: string | null;
                    date_format: string;
                    time_format: string;
                    instance_name: string | null;
                    instance_url: string | null;
                    is_network_use_dns_cache: boolean | null;
                    network_dns_cache_min_ttl: number | null;
                    network_dns_cache_max_ttl: number | null;
                    is_network_use_custom_dns_resolver: boolean | null;
                    network_custom_dns_resolver_ipv4_primary: string | null;
                    network_custom_dns_resolver_ipv4_secondary: string | null;
                    network_custom_dns_resolver_ipv6_primary: string | null;
                    network_custom_dns_resolver_ipv6_secondary: string | null;
                    is_network_force_ipv4_resolution: boolean | null;
                    is_network_api_request_timeout_secs: number | null;
                    is_digest_enabled: boolean | null;
                    digest_day: number | null;
                    digest_hour: number | null;
                    is_notify_discord_provider_enabled: boolean | null;
                    notify_discord_bot_username: string | null;
                    notify_discord_bot_avatar_url: string | null;
                    notify_discord_mention_role_id: string | null;
                    notify_discord_use_thread_id: string | null;
                    is_notify_discord_use_mentions: boolean | null;
                    is_notify_email_provider_enabled: boolean | null;
                    notify_email_sender_email: string | null;
                    notify_email_resend_api_key: string | null;
                    is_notify_sms_provider_enabled: boolean | null;
                    notify_sms_twilio_account_sid: string | null;
                    notify_sms_twilio_sender_number: string | null;
                    notify_sms_twilio_auth_token: string | null;
                    is_notify_webpush_provider_enabled: boolean | null;
                    notify_webpush_vapid_contact_email: string | null;
                    notify_webpush_vapid_public_key: string | null;
                    notify_webpush_vapid_subject: string | null;
                    is_version_check_enabled: boolean | null;
                    version: number;
                    notify_webpush_vapid_private_key: string | null;
                };
                Insert: {
                    singleton?: boolean;
                    country?: string;
                    region?: string;
                    is_setup_complete?: boolean | null;
                    updated_at?: string;
                    currency?: string;
                    stash_api_key?: string | null;
                    is_stash_api_enabled?: boolean;
                    is_redbark_api_enabled?: boolean;
                    is_coinmarketcap_api_enabled?: boolean;
                    is_brandfetch_api_enabled?: boolean;
                    is_goldapi_api_enabled?: boolean;
                    is_openai_api_enabled?: boolean;
                    is_stripe_api_enabled?: boolean;
                    redbark_api_key?: string | null;
                    coinmarketcap_api_key?: string | null;
                    brandfetch_api_key?: string | null;
                    brandfetch_client_id?: string | null;
                    goldapi_api_key?: string | null;
                    openai_api_key?: string | null;
                    stash_pro_product_key?: string | null;
                    timezone?: string | null;
                    date_format?: string;
                    time_format?: string;
                    instance_name?: string | null;
                    instance_url?: string | null;
                    is_network_use_dns_cache?: boolean | null;
                    network_dns_cache_min_ttl?: number | null;
                    network_dns_cache_max_ttl?: number | null;
                    is_network_use_custom_dns_resolver?: boolean | null;
                    network_custom_dns_resolver_ipv4_primary?: string | null;
                    network_custom_dns_resolver_ipv4_secondary?: string | null;
                    network_custom_dns_resolver_ipv6_primary?: string | null;
                    network_custom_dns_resolver_ipv6_secondary?: string | null;
                    is_network_force_ipv4_resolution?: boolean | null;
                    is_network_api_request_timeout_secs?: number | null;
                    is_digest_enabled?: boolean | null;
                    digest_day?: number | null;
                    digest_hour?: number | null;
                    is_notify_discord_provider_enabled?: boolean | null;
                    notify_discord_bot_username?: string | null;
                    notify_discord_bot_avatar_url?: string | null;
                    notify_discord_mention_role_id?: string | null;
                    notify_discord_use_thread_id?: string | null;
                    is_notify_discord_use_mentions?: boolean | null;
                    is_notify_email_provider_enabled?: boolean | null;
                    notify_email_sender_email?: string | null;
                    notify_email_resend_api_key?: string | null;
                    is_notify_sms_provider_enabled?: boolean | null;
                    notify_sms_twilio_account_sid?: string | null;
                    notify_sms_twilio_sender_number?: string | null;
                    notify_sms_twilio_auth_token?: string | null;
                    is_notify_webpush_provider_enabled?: boolean | null;
                    notify_webpush_vapid_contact_email?: string | null;
                    notify_webpush_vapid_public_key?: string | null;
                    notify_webpush_vapid_subject?: string | null;
                    is_version_check_enabled?: boolean | null;
                    version?: number;
                    notify_webpush_vapid_private_key?: string | null;
                };
                Update: {
                    singleton?: boolean;
                    country?: string;
                    region?: string;
                    is_setup_complete?: boolean | null;
                    updated_at?: string;
                    currency?: string;
                    stash_api_key?: string | null;
                    is_stash_api_enabled?: boolean;
                    is_redbark_api_enabled?: boolean;
                    is_coinmarketcap_api_enabled?: boolean;
                    is_brandfetch_api_enabled?: boolean;
                    is_goldapi_api_enabled?: boolean;
                    is_openai_api_enabled?: boolean;
                    is_stripe_api_enabled?: boolean;
                    redbark_api_key?: string | null;
                    coinmarketcap_api_key?: string | null;
                    brandfetch_api_key?: string | null;
                    brandfetch_client_id?: string | null;
                    goldapi_api_key?: string | null;
                    openai_api_key?: string | null;
                    stash_pro_product_key?: string | null;
                    timezone?: string | null;
                    date_format?: string;
                    time_format?: string;
                    instance_name?: string | null;
                    instance_url?: string | null;
                    is_network_use_dns_cache?: boolean | null;
                    network_dns_cache_min_ttl?: number | null;
                    network_dns_cache_max_ttl?: number | null;
                    is_network_use_custom_dns_resolver?: boolean | null;
                    network_custom_dns_resolver_ipv4_primary?: string | null;
                    network_custom_dns_resolver_ipv4_secondary?: string | null;
                    network_custom_dns_resolver_ipv6_primary?: string | null;
                    network_custom_dns_resolver_ipv6_secondary?: string | null;
                    is_network_force_ipv4_resolution?: boolean | null;
                    is_network_api_request_timeout_secs?: number | null;
                    is_digest_enabled?: boolean | null;
                    digest_day?: number | null;
                    digest_hour?: number | null;
                    is_notify_discord_provider_enabled?: boolean | null;
                    notify_discord_bot_username?: string | null;
                    notify_discord_bot_avatar_url?: string | null;
                    notify_discord_mention_role_id?: string | null;
                    notify_discord_use_thread_id?: string | null;
                    is_notify_discord_use_mentions?: boolean | null;
                    is_notify_email_provider_enabled?: boolean | null;
                    notify_email_sender_email?: string | null;
                    notify_email_resend_api_key?: string | null;
                    is_notify_sms_provider_enabled?: boolean | null;
                    notify_sms_twilio_account_sid?: string | null;
                    notify_sms_twilio_sender_number?: string | null;
                    notify_sms_twilio_auth_token?: string | null;
                    is_notify_webpush_provider_enabled?: boolean | null;
                    notify_webpush_vapid_contact_email?: string | null;
                    notify_webpush_vapid_public_key?: string | null;
                    notify_webpush_vapid_subject?: string | null;
                    is_version_check_enabled?: boolean | null;
                    version?: number;
                    notify_webpush_vapid_private_key?: string | null;
                };
                Relationships: [];
            };
            liability: {
                Row: {
                    accelarated_payment_rate: number;
                    balance_source: string;
                    created_at: string;
                    credit_minimum_floor: number | null;
                    credit_minimum_percentage: number | null;
                    currency: string;
                    current_balance: number | null;
                    deleted_at: string | null;
                    end_date: string | null;
                    id: string;
                    interest_freq: number;
                    interest_rate_annum: number | null;
                    linked_account: string | null;
                    min_payment_amount: number | null;
                    min_payment_freq:
                        | Database["public"]["Enums"]["money_frequency"]
                        | null;
                    modified_at: string | null;
                    name: string | null;
                    next_payment_date: string | null;
                    rate_type: string | null;
                    repayment_type: string | null;
                    start_balance: number;
                    start_date: string | null;
                    synced_fields: string[];
                    type: Database["public"]["Enums"]["liability_type"];
                    user: string;
                    wealth_frequency: string | null;
                    wealth_interest_rate: number | null;
                    wealth_minimum_payment: number | null;
                    wealth_start_balance: number | null;
                    wealth_type: string | null;
                };
                Insert: {
                    accelarated_payment_rate?: number;
                    balance_source?: string;
                    created_at?: string;
                    credit_minimum_floor?: number | null;
                    credit_minimum_percentage?: number | null;
                    currency?: string;
                    current_balance?: number | null;
                    deleted_at?: string | null;
                    end_date?: string | null;
                    id?: string;
                    interest_freq?: number;
                    interest_rate_annum?: number | null;
                    linked_account?: string | null;
                    min_payment_amount?: number | null;
                    min_payment_freq?:
                        | Database["public"]["Enums"]["money_frequency"]
                        | null;
                    modified_at?: string | null;
                    name?: string | null;
                    next_payment_date?: string | null;
                    rate_type?: string | null;
                    repayment_type?: string | null;
                    start_balance: number;
                    start_date?: string | null;
                    synced_fields?: string[];
                    type: Database["public"]["Enums"]["liability_type"];
                    user: string;
                    wealth_frequency?: string | null;
                    wealth_interest_rate?: number | null;
                    wealth_minimum_payment?: number | null;
                    wealth_start_balance?: number | null;
                    wealth_type?: string | null;
                };
                Update: {
                    accelarated_payment_rate?: number;
                    balance_source?: string;
                    created_at?: string;
                    credit_minimum_floor?: number | null;
                    credit_minimum_percentage?: number | null;
                    currency?: string;
                    current_balance?: number | null;
                    deleted_at?: string | null;
                    end_date?: string | null;
                    id?: string;
                    interest_freq?: number;
                    interest_rate_annum?: number | null;
                    linked_account?: string | null;
                    min_payment_amount?: number | null;
                    min_payment_freq?:
                        | Database["public"]["Enums"]["money_frequency"]
                        | null;
                    modified_at?: string | null;
                    name?: string | null;
                    next_payment_date?: string | null;
                    rate_type?: string | null;
                    repayment_type?: string | null;
                    start_balance?: number;
                    start_date?: string | null;
                    synced_fields?: string[];
                    type?: Database["public"]["Enums"]["liability_type"];
                    user?: string;
                    wealth_frequency?: string | null;
                    wealth_interest_rate?: number | null;
                    wealth_minimum_payment?: number | null;
                    wealth_start_balance?: number | null;
                    wealth_type?: string | null;
                };
                Relationships: [
                    {
                        foreignKeyName: "liability_linked_account_fkey";
                        columns: ["user", "linked_account"];
                        isOneToOne: false;
                        referencedRelation: "bank_account_dto";
                        referencedColumns: ["user", "id"];
                    },
                    {
                        foreignKeyName: "liability_linked_account_fkey";
                        columns: ["user", "linked_account"];
                        isOneToOne: false;
                        referencedRelation: "income_account_dto";
                        referencedColumns: ["user", "id"];
                    },
                    {
                        foreignKeyName: "liability_linked_account_fkey";
                        columns: ["user", "linked_account"];
                        isOneToOne: false;
                        referencedRelation: "redbark_account";
                        referencedColumns: ["user", "id"];
                    },
                    {
                        foreignKeyName: "liability_user_fkey";
                        columns: ["user"];
                        isOneToOne: false;
                        referencedRelation: "User";
                        referencedColumns: ["id"];
                    },
                ];
            };
            liability_observation: {
                Row: {
                    balance: number | null;
                    currency: string;
                    date: string;
                    id: string;
                    interest_rate: number | null;
                    liability_id: string;
                    observed_at: string;
                    source: string;
                    user: string;
                };
                Insert: {
                    balance?: number | null;
                    currency: string;
                    date: string;
                    id?: string;
                    interest_rate?: number | null;
                    liability_id: string;
                    observed_at: string;
                    source: string;
                    user: string;
                };
                Update: {
                    balance?: number | null;
                    currency?: string;
                    date?: string;
                    id?: string;
                    interest_rate?: number | null;
                    liability_id?: string;
                    observed_at?: string;
                    source?: string;
                    user?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "liability_observation_user_fkey";
                        columns: ["user"];
                        isOneToOne: false;
                        referencedRelation: "User";
                        referencedColumns: ["id"];
                    },
                    {
                        foreignKeyName: "liability_observation_user_liability_id_fkey";
                        columns: ["user", "liability_id"];
                        isOneToOne: false;
                        referencedRelation: "liability";
                        referencedColumns: ["user", "id"];
                    },
                    {
                        foreignKeyName: "liability_observation_user_liability_id_fkey";
                        columns: ["user", "liability_id"];
                        isOneToOne: false;
                        referencedRelation: "liability_dto";
                        referencedColumns: ["user", "id"];
                    },
                ];
            };
            liability_payment: {
                Row: {
                    created_at: string;
                    date: string;
                    fees: number;
                    id: string;
                    interest: number;
                    liability_id: string;
                    principal: number;
                    user: string;
                };
                Insert: {
                    created_at?: string;
                    date: string;
                    fees: number;
                    id?: string;
                    interest: number;
                    liability_id: string;
                    principal: number;
                    user: string;
                };
                Update: {
                    created_at?: string;
                    date?: string;
                    fees?: number;
                    id?: string;
                    interest?: number;
                    liability_id?: string;
                    principal?: number;
                    user?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "liability_payment_user_fkey";
                        columns: ["user"];
                        isOneToOne: false;
                        referencedRelation: "User";
                        referencedColumns: ["id"];
                    },
                    {
                        foreignKeyName: "liability_payment_user_liability_id_fkey";
                        columns: ["user", "liability_id"];
                        isOneToOne: false;
                        referencedRelation: "liability";
                        referencedColumns: ["user", "id"];
                    },
                    {
                        foreignKeyName: "liability_payment_user_liability_id_fkey";
                        columns: ["user", "liability_id"];
                        isOneToOne: false;
                        referencedRelation: "liability_dto";
                        referencedColumns: ["user", "id"];
                    },
                ];
            };
            merchant: {
                Row: {
                    country_code: string | null;
                    created_at: string;
                    descriptor: string;
                    id: string;
                    identified_at: string | null;
                    identity: Json | null;
                    last_seen_at: string;
                    lookup_key: string;
                    merchant_name: string | null;
                    refresh_after: string | null;
                };
                Insert: {
                    country_code?: string | null;
                    created_at?: string;
                    descriptor: string;
                    id?: string;
                    identified_at?: string | null;
                    identity?: Json | null;
                    last_seen_at?: string;
                    lookup_key: string;
                    merchant_name?: string | null;
                    refresh_after?: string | null;
                };
                Update: {
                    country_code?: string | null;
                    created_at?: string;
                    descriptor?: string;
                    id?: string;
                    identified_at?: string | null;
                    identity?: Json | null;
                    last_seen_at?: string;
                    lookup_key?: string;
                    merchant_name?: string | null;
                    refresh_after?: string | null;
                };
                Relationships: [];
            };
            merchant_enrichment_job: {
                Row: {
                    attempts: number;
                    available_at: string;
                    last_attempted_at: string | null;
                    last_completed_at: string | null;
                    last_error: string | null;
                    lease_until: string | null;
                    merchant_id: string;
                    owner: string | null;
                    research_attempt: number;
                    stage: string;
                    state: string;
                    updated_at: string;
                };
                Insert: {
                    attempts?: number;
                    available_at?: string;
                    last_attempted_at?: string | null;
                    last_completed_at?: string | null;
                    last_error?: string | null;
                    lease_until?: string | null;
                    merchant_id: string;
                    owner?: string | null;
                    research_attempt?: number;
                    stage?: string;
                    state?: string;
                    updated_at?: string;
                };
                Update: {
                    attempts?: number;
                    available_at?: string;
                    last_attempted_at?: string | null;
                    last_completed_at?: string | null;
                    last_error?: string | null;
                    lease_until?: string | null;
                    merchant_id?: string;
                    owner?: string | null;
                    research_attempt?: number;
                    stage?: string;
                    state?: string;
                    updated_at?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "merchant_enrichment_job_merchant_id_fkey";
                        columns: ["merchant_id"];
                        isOneToOne: true;
                        referencedRelation: "merchant";
                        referencedColumns: ["id"];
                    },
                ];
            };
            merchant_logo: {
                Row: {
                    content: string;
                    content_type: string;
                    domain: string;
                    expires_at: string;
                    fetched_at: string;
                    merchant_id: string;
                    sha256: string | null;
                    sha512: string | null;
                };
                Insert: {
                    content: string;
                    content_type: string;
                    domain: string;
                    expires_at: string;
                    fetched_at?: string;
                    merchant_id: string;
                    sha256?: string | null;
                    sha512?: never;
                };
                Update: {
                    content?: string;
                    content_type?: string;
                    domain?: string;
                    expires_at?: string;
                    fetched_at?: string;
                    merchant_id?: string;
                    sha256?: string | null;
                    sha512?: never;
                };
                Relationships: [
                    {
                        foreignKeyName: "merchant_logo_merchant_id_fkey";
                        columns: ["merchant_id"];
                        isOneToOne: true;
                        referencedRelation: "merchant";
                        referencedColumns: ["id"];
                    },
                ];
            };
            merchant_provider_usage: {
                Row: {
                    period: string;
                    provider: string;
                    used: number;
                };
                Insert: {
                    period: string;
                    provider: string;
                    used?: number;
                };
                Update: {
                    period?: string;
                    provider?: string;
                    used?: number;
                };
                Relationships: [];
            };
            notification_delivery: {
                Row: {
                    attempts: number;
                    available_at: string;
                    channel: string;
                    completed_at: string | null;
                    created_at: string;
                    dedupe_key: string;
                    device_id: string | null;
                    error_code: string | null;
                    event: string;
                    id: string;
                    lease_token: string | null;
                    lease_until: string | null;
                    payload: Json;
                    provider_id: string | null;
                    status: string;
                    user: string;
                };
                Insert: {
                    attempts?: number;
                    available_at?: string;
                    channel: string;
                    completed_at?: string | null;
                    created_at?: string;
                    dedupe_key: string;
                    device_id?: string | null;
                    error_code?: string | null;
                    event: string;
                    id?: string;
                    lease_token?: string | null;
                    lease_until?: string | null;
                    payload: Json;
                    provider_id?: string | null;
                    status?: string;
                    user: string;
                };
                Update: {
                    attempts?: number;
                    available_at?: string;
                    channel?: string;
                    completed_at?: string | null;
                    created_at?: string;
                    dedupe_key?: string;
                    device_id?: string | null;
                    error_code?: string | null;
                    event?: string;
                    id?: string;
                    lease_token?: string | null;
                    lease_until?: string | null;
                    payload?: Json;
                    provider_id?: string | null;
                    status?: string;
                    user?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "notification_delivery_device_id_fkey";
                        columns: ["user", "device_id"];
                        isOneToOne: false;
                        referencedRelation: "push_subscription";
                        referencedColumns: ["user", "id"];
                    },
                    {
                        foreignKeyName: "notification_delivery_user_fkey";
                        columns: ["user"];
                        isOneToOne: false;
                        referencedRelation: "User";
                        referencedColumns: ["id"];
                    },
                ];
            };
            notification_job: {
                Row: {
                    failures: number;
                    id: boolean;
                    last_finished_at: string | null;
                    last_started_at: string | null;
                    processed: number;
                    status: string;
                };
                Insert: {
                    failures?: number;
                    id?: boolean;
                    last_finished_at?: string | null;
                    last_started_at?: string | null;
                    processed?: number;
                    status?: string;
                };
                Update: {
                    failures?: number;
                    id?: boolean;
                    last_finished_at?: string | null;
                    last_started_at?: string | null;
                    processed?: number;
                    status?: string;
                };
                Relationships: [];
            };
            notification_preference: {
                Row: {
                    config: Json;
                    discord_webhook: string | null;
                    enabled_at: string;
                    next_scan_at: string;
                    updated_at: string;
                    user: string;
                    version: number;
                };
                Insert: {
                    config?: Json;
                    discord_webhook?: string | null;
                    enabled_at?: string;
                    next_scan_at?: string;
                    updated_at?: string;
                    user: string;
                    version?: number;
                };
                Update: {
                    config?: Json;
                    discord_webhook?: string | null;
                    enabled_at?: string;
                    next_scan_at?: string;
                    updated_at?: string;
                    user?: string;
                    version?: number;
                };
                Relationships: [
                    {
                        foreignKeyName: "notification_preference_user_fkey";
                        columns: ["user"];
                        isOneToOne: true;
                        referencedRelation: "User";
                        referencedColumns: ["id"];
                    },
                ];
            };
            other_asset: {
                Row: {
                    asset_type: string;
                    created_at: string;
                    currency: string;
                    current_value: number;
                    deleted_at: string | null;
                    id: string;
                    linked_liability: string | null;
                    metal_price_id: string | null;
                    name: string;
                    purchase_value: number;
                    quantity_grams: number | null;
                    user: string;
                    valuation_date: string | null;
                };
                Insert: {
                    asset_type?: string;
                    created_at?: string;
                    currency?: string;
                    current_value: number;
                    deleted_at?: string | null;
                    id?: string;
                    linked_liability?: string | null;
                    metal_price_id?: string | null;
                    name: string;
                    purchase_value: number;
                    quantity_grams?: number | null;
                    user: string;
                    valuation_date?: string | null;
                };
                Update: {
                    asset_type?: string;
                    created_at?: string;
                    currency?: string;
                    current_value?: number;
                    deleted_at?: string | null;
                    id?: string;
                    linked_liability?: string | null;
                    metal_price_id?: string | null;
                    name?: string;
                    purchase_value?: number;
                    quantity_grams?: number | null;
                    user?: string;
                    valuation_date?: string | null;
                };
                Relationships: [
                    {
                        foreignKeyName: "other_asset_metal_price_id_fkey";
                        columns: ["metal_price_id"];
                        isOneToOne: false;
                        referencedRelation: "precious_metal_price";
                        referencedColumns: ["id"];
                    },
                    {
                        foreignKeyName: "other_asset_user_fkey";
                        columns: ["user"];
                        isOneToOne: false;
                        referencedRelation: "User";
                        referencedColumns: ["id"];
                    },
                    {
                        foreignKeyName: "other_asset_user_linked_liability_fkey";
                        columns: ["user", "linked_liability"];
                        isOneToOne: false;
                        referencedRelation: "liability";
                        referencedColumns: ["user", "id"];
                    },
                    {
                        foreignKeyName: "other_asset_user_linked_liability_fkey";
                        columns: ["user", "linked_liability"];
                        isOneToOne: false;
                        referencedRelation: "liability_dto";
                        referencedColumns: ["user", "id"];
                    },
                ];
            };
            payee: {
                Row: {
                    archived_at: string | null;
                    created_at: string;
                    id: string;
                    name: string;
                    normalized_name: string | null;
                    updated_at: string;
                    user: string;
                };
                Insert: {
                    archived_at?: string | null;
                    created_at?: string;
                    id?: string;
                    name: string;
                    normalized_name?: string | null;
                    updated_at?: string;
                    user: string;
                };
                Update: {
                    archived_at?: string | null;
                    created_at?: string;
                    id?: string;
                    name?: string;
                    normalized_name?: string | null;
                    updated_at?: string;
                    user?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "payee_user_fkey";
                        columns: ["user"];
                        isOneToOne: false;
                        referencedRelation: "User";
                        referencedColumns: ["id"];
                    },
                ];
            };
            precious_metal_price: {
                Row: {
                    ask: number | null;
                    bid: number | null;
                    change: number | null;
                    change_percent: number | null;
                    currency: string;
                    currency_info: Json;
                    day_range: Json | null;
                    exchange: string | null;
                    fetched_at: string;
                    high_price: number | null;
                    id: string;
                    low_price: number | null;
                    market_open_at: string | null;
                    melt_price_per_gram: Json;
                    metal: string;
                    observed_at: string;
                    open_price: number | null;
                    previous_close_price: number | null;
                    price_date: string;
                    price_per_gram: number;
                    price_per_troy_ounce: number;
                    price_per_unit: Json;
                    provider: string;
                    provider_symbol: string | null;
                    raw_response: Json;
                    request_id: string;
                    spread: Json | null;
                    unit: string;
                };
                Insert: {
                    ask?: number | null;
                    bid?: number | null;
                    change?: number | null;
                    change_percent?: number | null;
                    currency: string;
                    currency_info: Json;
                    day_range?: Json | null;
                    exchange?: string | null;
                    fetched_at?: string;
                    high_price?: number | null;
                    id?: string;
                    low_price?: number | null;
                    market_open_at?: string | null;
                    melt_price_per_gram: Json;
                    metal: string;
                    observed_at: string;
                    open_price?: number | null;
                    previous_close_price?: number | null;
                    price_date: string;
                    price_per_gram: number;
                    price_per_troy_ounce: number;
                    price_per_unit: Json;
                    provider?: string;
                    provider_symbol?: string | null;
                    raw_response: Json;
                    request_id: string;
                    spread?: Json | null;
                    unit?: string;
                };
                Update: {
                    ask?: number | null;
                    bid?: number | null;
                    change?: number | null;
                    change_percent?: number | null;
                    currency?: string;
                    currency_info?: Json;
                    day_range?: Json | null;
                    exchange?: string | null;
                    fetched_at?: string;
                    high_price?: number | null;
                    id?: string;
                    low_price?: number | null;
                    market_open_at?: string | null;
                    melt_price_per_gram?: Json;
                    metal?: string;
                    observed_at?: string;
                    open_price?: number | null;
                    previous_close_price?: number | null;
                    price_date?: string;
                    price_per_gram?: number;
                    price_per_troy_ounce?: number;
                    price_per_unit?: Json;
                    provider?: string;
                    provider_symbol?: string | null;
                    raw_response?: Json;
                    request_id?: string;
                    spread?: Json | null;
                    unit?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "precious_metal_price_request_id_fkey";
                        columns: ["request_id"];
                        isOneToOne: true;
                        referencedRelation: "precious_metal_request";
                        referencedColumns: ["id"];
                    },
                ];
            };
            precious_metal_request: {
                Row: {
                    completed_at: string | null;
                    currency: string;
                    error_code: string | null;
                    id: string;
                    metal: string;
                    price_date: string;
                    started_at: string;
                    status: string;
                };
                Insert: {
                    completed_at?: string | null;
                    currency: string;
                    error_code?: string | null;
                    id?: string;
                    metal: string;
                    price_date: string;
                    started_at?: string;
                    status?: string;
                };
                Update: {
                    completed_at?: string | null;
                    currency?: string;
                    error_code?: string | null;
                    id?: string;
                    metal?: string;
                    price_date?: string;
                    started_at?: string;
                    status?: string;
                };
                Relationships: [];
            };
            property: {
                Row: {
                    country_code?: string | null;
                    automatic_valuation?: boolean;
                    valuation_revision?: number;
                    valuation_lease_token?: string | null;
                    valuation_lease_expires_at?: string | null;
                    valuation_last_checked_at?: string | null;
                    valuation_next_check_at?: string | null;
                    valuation_last_error_code?: string | null;
                    valuation_estimate?: Json | null;
                    valuation_manual_date?: string | null;
                    address_city: string | null;
                    address_line_1: string | null;
                    address_line_2: string | null;
                    address_postcode: string | null;
                    address_state: string | null;
                    au_realestate_property_id: string | null;
                    cover_photo_path: string | null;
                    created_at: string;
                    currency: string;
                    current_value: number;
                    deleted_at: string | null;
                    id: string;
                    is_manage_value: boolean | null;
                    is_primary_residence: boolean;
                    loan1_linked_liability: string | null;
                    loan2_linked_liability: string | null;
                    loan3_linked_liability: string | null;
                    loan4_linked_liability: string | null;
                    modified_at: string | null;
                    move_in_date: string | null;
                    move_out_date: string | null;
                    name: string | null;
                    purchase_value: number;
                    user: string;
                    valuation_date: string | null;
                    wealth_current_value: number | null;
                    wealth_purchase_value: number | null;
                };
                Insert: {
                    country_code?: string | null;
                    automatic_valuation?: boolean;
                    valuation_revision?: number;
                    valuation_lease_token?: string | null;
                    valuation_lease_expires_at?: string | null;
                    valuation_last_checked_at?: string | null;
                    valuation_next_check_at?: string | null;
                    valuation_last_error_code?: string | null;
                    valuation_estimate?: Json | null;
                    valuation_manual_date?: string | null;
                    address_city?: string | null;
                    address_line_1?: string | null;
                    address_line_2?: string | null;
                    address_postcode?: string | null;
                    address_state?: string | null;
                    au_realestate_property_id?: string | null;
                    cover_photo_path?: string | null;
                    created_at?: string;
                    currency?: string;
                    current_value: number;
                    deleted_at?: string | null;
                    id?: string;
                    is_manage_value?: boolean | null;
                    is_primary_residence?: boolean;
                    loan1_linked_liability?: string | null;
                    loan2_linked_liability?: string | null;
                    loan3_linked_liability?: string | null;
                    loan4_linked_liability?: string | null;
                    modified_at?: string | null;
                    move_in_date?: string | null;
                    move_out_date?: string | null;
                    name?: string | null;
                    purchase_value: number;
                    user: string;
                    valuation_date?: string | null;
                    wealth_current_value?: number | null;
                    wealth_purchase_value?: number | null;
                };
                Update: {
                    country_code?: string | null;
                    automatic_valuation?: boolean;
                    valuation_revision?: number;
                    valuation_lease_token?: string | null;
                    valuation_lease_expires_at?: string | null;
                    valuation_last_checked_at?: string | null;
                    valuation_next_check_at?: string | null;
                    valuation_last_error_code?: string | null;
                    valuation_estimate?: Json | null;
                    valuation_manual_date?: string | null;
                    address_city?: string | null;
                    address_line_1?: string | null;
                    address_line_2?: string | null;
                    address_postcode?: string | null;
                    address_state?: string | null;
                    au_realestate_property_id?: string | null;
                    cover_photo_path?: string | null;
                    created_at?: string;
                    currency?: string;
                    current_value?: number;
                    deleted_at?: string | null;
                    id?: string;
                    is_manage_value?: boolean | null;
                    is_primary_residence?: boolean;
                    loan1_linked_liability?: string | null;
                    loan2_linked_liability?: string | null;
                    loan3_linked_liability?: string | null;
                    loan4_linked_liability?: string | null;
                    modified_at?: string | null;
                    move_in_date?: string | null;
                    move_out_date?: string | null;
                    name?: string | null;
                    purchase_value?: number;
                    user?: string;
                    valuation_date?: string | null;
                    wealth_current_value?: number | null;
                    wealth_purchase_value?: number | null;
                };
                Relationships: [
                    {
                        foreignKeyName: "property_loan1_linked_liability_fkey";
                        columns: ["user", "loan1_linked_liability"];
                        isOneToOne: false;
                        referencedRelation: "liability";
                        referencedColumns: ["user", "id"];
                    },
                    {
                        foreignKeyName: "property_loan1_linked_liability_fkey";
                        columns: ["user", "loan1_linked_liability"];
                        isOneToOne: false;
                        referencedRelation: "liability_dto";
                        referencedColumns: ["user", "id"];
                    },
                    {
                        foreignKeyName: "property_loan2_linked_liability_fkey";
                        columns: ["user", "loan2_linked_liability"];
                        isOneToOne: false;
                        referencedRelation: "liability";
                        referencedColumns: ["user", "id"];
                    },
                    {
                        foreignKeyName: "property_loan2_linked_liability_fkey";
                        columns: ["user", "loan2_linked_liability"];
                        isOneToOne: false;
                        referencedRelation: "liability_dto";
                        referencedColumns: ["user", "id"];
                    },
                    {
                        foreignKeyName: "property_loan3_linked_liability_fkey";
                        columns: ["user", "loan3_linked_liability"];
                        isOneToOne: false;
                        referencedRelation: "liability";
                        referencedColumns: ["user", "id"];
                    },
                    {
                        foreignKeyName: "property_loan3_linked_liability_fkey";
                        columns: ["user", "loan3_linked_liability"];
                        isOneToOne: false;
                        referencedRelation: "liability_dto";
                        referencedColumns: ["user", "id"];
                    },
                    {
                        foreignKeyName: "property_loan4_linked_liability_fkey";
                        columns: ["user", "loan4_linked_liability"];
                        isOneToOne: false;
                        referencedRelation: "liability";
                        referencedColumns: ["user", "id"];
                    },
                    {
                        foreignKeyName: "property_loan4_linked_liability_fkey";
                        columns: ["user", "loan4_linked_liability"];
                        isOneToOne: false;
                        referencedRelation: "liability_dto";
                        referencedColumns: ["user", "id"];
                    },
                    {
                        foreignKeyName: "property_user_fkey";
                        columns: ["user"];
                        isOneToOne: false;
                        referencedRelation: "User";
                        referencedColumns: ["id"];
                    },
                ];
            };
            property_valuation_cooldown: {
                Row: {
                    retry_at: string;
                    singleton: boolean;
                };
                Insert: {
                    retry_at: string;
                    singleton?: boolean;
                };
                Update: {
                    retry_at?: string;
                    singleton?: boolean;
                };
                Relationships: [];
            };
            push_subscription: {
                Row: {
                    created_at: string;
                    endpoint_hash: string;
                    id: string;
                    label: string;
                    last_used_at: string | null;
                    subscription: string;
                    user: string;
                };
                Insert: {
                    created_at?: string;
                    endpoint_hash: string;
                    id?: string;
                    label: string;
                    last_used_at?: string | null;
                    subscription: string;
                    user: string;
                };
                Update: {
                    created_at?: string;
                    endpoint_hash?: string;
                    id?: string;
                    label?: string;
                    last_used_at?: string | null;
                    subscription?: string;
                    user?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "push_subscription_user_fkey";
                        columns: ["user"];
                        isOneToOne: false;
                        referencedRelation: "User";
                        referencedColumns: ["id"];
                    },
                ];
            };
            recurring_decision: {
                Row: {
                    budget_id: string | null;
                    created_at: string;
                    decision: string;
                    group_key: string;
                    id: string;
                    user: string;
                };
                Insert: {
                    budget_id?: string | null;
                    created_at?: string;
                    decision: string;
                    group_key: string;
                    id?: string;
                    user: string;
                };
                Update: {
                    budget_id?: string | null;
                    created_at?: string;
                    decision?: string;
                    group_key?: string;
                    id?: string;
                    user?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "recurring_decision_budget_id_fkey";
                        columns: ["user", "budget_id"];
                        isOneToOne: false;
                        referencedRelation: "budget";
                        referencedColumns: ["user", "id"];
                    },
                    {
                        foreignKeyName: "recurring_decision_budget_id_fkey";
                        columns: ["user", "budget_id"];
                        isOneToOne: false;
                        referencedRelation: "budget_dto";
                        referencedColumns: ["user", "id"];
                    },
                    {
                        foreignKeyName: "recurring_decision_user_fkey";
                        columns: ["user"];
                        isOneToOne: false;
                        referencedRelation: "User";
                        referencedColumns: ["id"];
                    },
                ];
            };
            redbark_account: {
                Row: {
                    account_number: string | null;
                    category: string | null;
                    changed_at: string | null;
                    created_at: string;
                    currency: string | null;
                    deleted_at: string | null;
                    id: string;
                    institution_id: string | null;
                    institution_logo: string | null;
                    institution_name: string | null;
                    is_livemode: boolean | null;
                    last_updated_at: string | null;
                    name: string | null;
                    nickname: string | null;
                    observed_at: string | null;
                    payload: Json | null;
                    provider: string | null;
                    remote_connection_id: string | null;
                    remote_id: string;
                    status: string | null;
                    type: string | null;
                    user: string;
                    user_redbark_id: string;
                };
                Insert: {
                    account_number?: string | null;
                    category?: string | null;
                    changed_at?: string | null;
                    created_at?: string;
                    currency?: string | null;
                    deleted_at?: string | null;
                    id?: string;
                    institution_id?: string | null;
                    institution_logo?: string | null;
                    institution_name?: string | null;
                    is_livemode?: boolean | null;
                    last_updated_at?: string | null;
                    name?: string | null;
                    nickname?: string | null;
                    observed_at?: string | null;
                    payload?: Json | null;
                    provider?: string | null;
                    remote_connection_id?: string | null;
                    remote_id: string;
                    status?: string | null;
                    type?: string | null;
                    user: string;
                    user_redbark_id: string;
                };
                Update: {
                    account_number?: string | null;
                    category?: string | null;
                    changed_at?: string | null;
                    created_at?: string;
                    currency?: string | null;
                    deleted_at?: string | null;
                    id?: string;
                    institution_id?: string | null;
                    institution_logo?: string | null;
                    institution_name?: string | null;
                    is_livemode?: boolean | null;
                    last_updated_at?: string | null;
                    name?: string | null;
                    nickname?: string | null;
                    observed_at?: string | null;
                    payload?: Json | null;
                    provider?: string | null;
                    remote_connection_id?: string | null;
                    remote_id?: string;
                    status?: string | null;
                    type?: string | null;
                    user?: string;
                    user_redbark_id?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "redbark_account_institution_fkey";
                        columns: [
                            "user_redbark_id",
                            "provider",
                            "institution_id",
                        ];
                        isOneToOne: false;
                        referencedRelation: "redbark_institution";
                        referencedColumns: [
                            "user_redbark_id",
                            "provider",
                            "id",
                        ];
                    },
                    {
                        foreignKeyName: "redbark_account_owner_fkey";
                        columns: ["user_redbark_id", "user"];
                        isOneToOne: false;
                        referencedRelation: "user_redbark";
                        referencedColumns: ["id", "user"];
                    },
                    {
                        foreignKeyName: "redbark_account_user_fkey";
                        columns: ["user"];
                        isOneToOne: false;
                        referencedRelation: "User";
                        referencedColumns: ["id"];
                    },
                ];
            };
            redbark_account_details: {
                Row: {
                    account_id: string;
                    changed_at: string;
                    deleted_at: string | null;
                    deposit_rate: string | null;
                    id: string;
                    lending_rate: string | null;
                    observed_at: string;
                    payload: Json;
                    product_name: string | null;
                    user_redbark_id: string;
                };
                Insert: {
                    account_id: string;
                    changed_at: string;
                    deleted_at?: string | null;
                    deposit_rate?: string | null;
                    id?: string;
                    lending_rate?: string | null;
                    observed_at: string;
                    payload: Json;
                    product_name?: string | null;
                    user_redbark_id: string;
                };
                Update: {
                    account_id?: string;
                    changed_at?: string;
                    deleted_at?: string | null;
                    deposit_rate?: string | null;
                    id?: string;
                    lending_rate?: string | null;
                    observed_at?: string;
                    payload?: Json;
                    product_name?: string | null;
                    user_redbark_id?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "redbark_account_details_user_redbark_id_account_id_fkey";
                        columns: ["user_redbark_id", "account_id"];
                        isOneToOne: true;
                        referencedRelation: "redbark_account";
                        referencedColumns: ["user_redbark_id", "id"];
                    },
                    {
                        foreignKeyName: "redbark_account_details_user_redbark_id_account_id_fkey";
                        columns: ["user_redbark_id", "account_id"];
                        isOneToOne: true;
                        referencedRelation: "redbark_accounts";
                        referencedColumns: ["user_redbark_id", "id"];
                    },
                    {
                        foreignKeyName: "redbark_account_details_user_redbark_id_fkey";
                        columns: ["user_redbark_id"];
                        isOneToOne: false;
                        referencedRelation: "user_redbark";
                        referencedColumns: ["id"];
                    },
                ];
            };
            redbark_balance: {
                Row: {
                    account_id: string;
                    available_amount: number | null;
                    changed_at: string;
                    currency: string | null;
                    current_amount: number | null;
                    deleted_at: string | null;
                    freshness: string | null;
                    id: string;
                    observed_at: string;
                    payload: Json;
                    user_redbark_id: string;
                };
                Insert: {
                    account_id: string;
                    available_amount?: number | null;
                    changed_at: string;
                    currency?: string | null;
                    current_amount?: number | null;
                    deleted_at?: string | null;
                    freshness?: string | null;
                    id?: string;
                    observed_at: string;
                    payload: Json;
                    user_redbark_id: string;
                };
                Update: {
                    account_id?: string;
                    available_amount?: number | null;
                    changed_at?: string;
                    currency?: string | null;
                    current_amount?: number | null;
                    deleted_at?: string | null;
                    freshness?: string | null;
                    id?: string;
                    observed_at?: string;
                    payload?: Json;
                    user_redbark_id?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "redbark_balance_user_redbark_id_account_id_fkey";
                        columns: ["user_redbark_id", "account_id"];
                        isOneToOne: true;
                        referencedRelation: "redbark_account";
                        referencedColumns: ["user_redbark_id", "id"];
                    },
                    {
                        foreignKeyName: "redbark_balance_user_redbark_id_account_id_fkey";
                        columns: ["user_redbark_id", "account_id"];
                        isOneToOne: true;
                        referencedRelation: "redbark_accounts";
                        referencedColumns: ["user_redbark_id", "id"];
                    },
                    {
                        foreignKeyName: "redbark_balance_user_redbark_id_fkey";
                        columns: ["user_redbark_id"];
                        isOneToOne: false;
                        referencedRelation: "user_redbark";
                        referencedColumns: ["id"];
                    },
                ];
            };
            redbark_category: {
                Row: {
                    archived: boolean | null;
                    changed_at: string;
                    color: string | null;
                    deleted_at: string | null;
                    icon: string | null;
                    id: string;
                    name: string | null;
                    observed_at: string;
                    parent_id: string | null;
                    payload: Json;
                    position: number | null;
                    remote_id: string;
                    source_parent_id: string | null;
                    tabler_icon: string | null;
                    user_redbark_id: string;
                };
                Insert: {
                    archived?: boolean | null;
                    changed_at: string;
                    color?: string | null;
                    deleted_at?: string | null;
                    icon?: string | null;
                    id?: string;
                    name?: string | null;
                    observed_at: string;
                    parent_id?: string | null;
                    payload: Json;
                    position?: number | null;
                    remote_id: string;
                    source_parent_id?: string | null;
                    tabler_icon?: string | null;
                    user_redbark_id: string;
                };
                Update: {
                    archived?: boolean | null;
                    changed_at?: string;
                    color?: string | null;
                    deleted_at?: string | null;
                    icon?: string | null;
                    id?: string;
                    name?: string | null;
                    observed_at?: string;
                    parent_id?: string | null;
                    payload?: Json;
                    position?: number | null;
                    remote_id?: string;
                    source_parent_id?: string | null;
                    tabler_icon?: string | null;
                    user_redbark_id?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "redbark_category_user_redbark_id_fkey";
                        columns: ["user_redbark_id"];
                        isOneToOne: false;
                        referencedRelation: "user_redbark";
                        referencedColumns: ["id"];
                    },
                    {
                        foreignKeyName: "redbark_category_user_redbark_id_parent_id_fkey";
                        columns: ["user_redbark_id", "parent_id"];
                        isOneToOne: false;
                        referencedRelation: "redbark_category";
                        referencedColumns: ["user_redbark_id", "id"];
                    },
                ];
            };
            redbark_consumer_cycle: {
                Row: {
                    finished_at: string | null;
                    id: string;
                    scheduled_hour: string;
                    source_account_id: string;
                    started_at: string;
                    status: string;
                };
                Insert: {
                    finished_at?: string | null;
                    id?: string;
                    scheduled_hour: string;
                    source_account_id: string;
                    started_at?: string;
                    status?: string;
                };
                Update: {
                    finished_at?: string | null;
                    id?: string;
                    scheduled_hour?: string;
                    source_account_id?: string;
                    started_at?: string;
                    status?: string;
                };
                Relationships: [];
            };
            redbark_consumer_lease: {
                Row: {
                    expires_at: string;
                    id: boolean;
                    owner: string;
                };
                Insert: {
                    expires_at: string;
                    id?: boolean;
                    owner: string;
                };
                Update: {
                    expires_at?: string;
                    id?: boolean;
                    owner?: string;
                };
                Relationships: [];
            };
            redbark_consumer_task: {
                Row: {
                    attempts: number;
                    available_at: string;
                    cycle_id: string;
                    error_code: string | null;
                    id: string;
                    job_key: string;
                    kind: string;
                    pages: number;
                    priority: number;
                    reconcile: boolean;
                    request_id: string | null;
                    revision: number;
                    rows_seen: number;
                    scope_id: string;
                    spec: Json;
                    state: Json;
                    status: string;
                    updated_at: string;
                };
                Insert: {
                    attempts?: number;
                    available_at?: string;
                    cycle_id: string;
                    error_code?: string | null;
                    id?: string;
                    job_key: string;
                    kind: string;
                    pages?: number;
                    priority?: number;
                    reconcile?: boolean;
                    request_id?: string | null;
                    revision?: number;
                    rows_seen?: number;
                    scope_id?: string;
                    spec: Json;
                    state?: Json;
                    status?: string;
                    updated_at?: string;
                };
                Update: {
                    attempts?: number;
                    available_at?: string;
                    cycle_id?: string;
                    error_code?: string | null;
                    id?: string;
                    job_key?: string;
                    kind?: string;
                    pages?: number;
                    priority?: number;
                    reconcile?: boolean;
                    request_id?: string | null;
                    revision?: number;
                    rows_seen?: number;
                    scope_id?: string;
                    spec?: Json;
                    state?: Json;
                    status?: string;
                    updated_at?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "redbark_consumer_task_cycle_id_fkey";
                        columns: ["cycle_id"];
                        isOneToOne: false;
                        referencedRelation: "redbark_consumer_cycle";
                        referencedColumns: ["id"];
                    },
                    {
                        foreignKeyName: "redbark_consumer_task_cycle_id_fkey";
                        columns: ["cycle_id"];
                        isOneToOne: false;
                        referencedRelation: "redbark_consumer_health";
                        referencedColumns: ["id"];
                    },
                ];
            };
            redbark_holding: {
                Row: {
                    account_id: string;
                    changed_at: string;
                    currency: string | null;
                    deleted_at: string | null;
                    id: string;
                    name: string | null;
                    observed_at: string;
                    payload: Json;
                    quantity: number | null;
                    remote_id: string;
                    remote_instrument_id: string | null;
                    symbol: string | null;
                    user_redbark_id: string;
                };
                Insert: {
                    account_id: string;
                    changed_at: string;
                    currency?: string | null;
                    deleted_at?: string | null;
                    id?: string;
                    name?: string | null;
                    observed_at: string;
                    payload: Json;
                    quantity?: number | null;
                    remote_id: string;
                    remote_instrument_id?: string | null;
                    symbol?: string | null;
                    user_redbark_id: string;
                };
                Update: {
                    account_id?: string;
                    changed_at?: string;
                    currency?: string | null;
                    deleted_at?: string | null;
                    id?: string;
                    name?: string | null;
                    observed_at?: string;
                    payload?: Json;
                    quantity?: number | null;
                    remote_id?: string;
                    remote_instrument_id?: string | null;
                    symbol?: string | null;
                    user_redbark_id?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "redbark_holding_user_redbark_id_account_id_fkey";
                        columns: ["user_redbark_id", "account_id"];
                        isOneToOne: false;
                        referencedRelation: "redbark_account";
                        referencedColumns: ["user_redbark_id", "id"];
                    },
                    {
                        foreignKeyName: "redbark_holding_user_redbark_id_account_id_fkey";
                        columns: ["user_redbark_id", "account_id"];
                        isOneToOne: false;
                        referencedRelation: "redbark_accounts";
                        referencedColumns: ["user_redbark_id", "id"];
                    },
                    {
                        foreignKeyName: "redbark_holding_user_redbark_id_fkey";
                        columns: ["user_redbark_id"];
                        isOneToOne: false;
                        referencedRelation: "user_redbark";
                        referencedColumns: ["id"];
                    },
                ];
            };
            redbark_institution: {
                Row: {
                    available: boolean | null;
                    changed_at: string;
                    country: string | null;
                    deleted_at: string | null;
                    directory_observed_at: string | null;
                    id: string;
                    logo: string | null;
                    name: string | null;
                    observed_at: string;
                    payload: Json;
                    provider: string;
                    remote_id: string;
                    type: string | null;
                    user_redbark_id: string;
                };
                Insert: {
                    available?: boolean | null;
                    changed_at: string;
                    country?: string | null;
                    deleted_at?: string | null;
                    directory_observed_at?: string | null;
                    id?: string;
                    logo?: string | null;
                    name?: string | null;
                    observed_at: string;
                    payload: Json;
                    provider: string;
                    remote_id: string;
                    type?: string | null;
                    user_redbark_id: string;
                };
                Update: {
                    available?: boolean | null;
                    changed_at?: string;
                    country?: string | null;
                    deleted_at?: string | null;
                    directory_observed_at?: string | null;
                    id?: string;
                    logo?: string | null;
                    name?: string | null;
                    observed_at?: string;
                    payload?: Json;
                    provider?: string;
                    remote_id?: string;
                    type?: string | null;
                    user_redbark_id?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "redbark_institution_user_redbark_id_fkey";
                        columns: ["user_redbark_id"];
                        isOneToOne: false;
                        referencedRelation: "user_redbark";
                        referencedColumns: ["id"];
                    },
                ];
            };
            redbark_request_gate: {
                Row: {
                    credential_id: string;
                    error_code: string | null;
                    operation: string;
                    request_id: string | null;
                    retry_at: string;
                    scope_id: string;
                    snapshot_pending: boolean;
                };
                Insert: {
                    credential_id: string;
                    error_code?: string | null;
                    operation: string;
                    request_id?: string | null;
                    retry_at?: string;
                    scope_id?: string;
                    snapshot_pending?: boolean;
                };
                Update: {
                    credential_id?: string;
                    error_code?: string | null;
                    operation?: string;
                    request_id?: string | null;
                    retry_at?: string;
                    scope_id?: string;
                    snapshot_pending?: boolean;
                };
                Relationships: [];
            };
            redbark_resource: {
                Row: {
                    changed_at: string;
                    deleted_at: string | null;
                    kind: string;
                    observed_at: string;
                    payload: Json;
                    resource_id: string;
                    scope_id: string;
                    seen_cycle: string;
                    source_account_id: string;
                };
                Insert: {
                    changed_at?: string;
                    deleted_at?: string | null;
                    kind: string;
                    observed_at?: string;
                    payload: Json;
                    resource_id: string;
                    scope_id?: string;
                    seen_cycle: string;
                    source_account_id: string;
                };
                Update: {
                    changed_at?: string;
                    deleted_at?: string | null;
                    kind?: string;
                    observed_at?: string;
                    payload?: Json;
                    resource_id?: string;
                    scope_id?: string;
                    seen_cycle?: string;
                    source_account_id?: string;
                };
                Relationships: [];
            };
            redbark_trade: {
                Row: {
                    account_id: string;
                    changed_at: string;
                    currency: string | null;
                    deleted_at: string | null;
                    id: string;
                    observed_at: string;
                    payload: Json;
                    quantity: number | null;
                    remote_id: string;
                    settlement_date: string | null;
                    symbol: string | null;
                    trade_date: string | null;
                    type: string | null;
                    user_redbark_id: string;
                };
                Insert: {
                    account_id: string;
                    changed_at: string;
                    currency?: string | null;
                    deleted_at?: string | null;
                    id?: string;
                    observed_at: string;
                    payload: Json;
                    quantity?: number | null;
                    remote_id: string;
                    settlement_date?: string | null;
                    symbol?: string | null;
                    trade_date?: string | null;
                    type?: string | null;
                    user_redbark_id: string;
                };
                Update: {
                    account_id?: string;
                    changed_at?: string;
                    currency?: string | null;
                    deleted_at?: string | null;
                    id?: string;
                    observed_at?: string;
                    payload?: Json;
                    quantity?: number | null;
                    remote_id?: string;
                    settlement_date?: string | null;
                    symbol?: string | null;
                    trade_date?: string | null;
                    type?: string | null;
                    user_redbark_id?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "redbark_trade_user_redbark_id_account_id_fkey";
                        columns: ["user_redbark_id", "account_id"];
                        isOneToOne: false;
                        referencedRelation: "redbark_account";
                        referencedColumns: ["user_redbark_id", "id"];
                    },
                    {
                        foreignKeyName: "redbark_trade_user_redbark_id_account_id_fkey";
                        columns: ["user_redbark_id", "account_id"];
                        isOneToOne: false;
                        referencedRelation: "redbark_accounts";
                        referencedColumns: ["user_redbark_id", "id"];
                    },
                    {
                        foreignKeyName: "redbark_trade_user_redbark_id_fkey";
                        columns: ["user_redbark_id"];
                        isOneToOne: false;
                        referencedRelation: "user_redbark";
                        referencedColumns: ["id"];
                    },
                ];
            };
            redbark_transaction: {
                Row: {
                    account_id: string;
                    amount: number | null;
                    category_id: string | null;
                    changed_at: string;
                    currency: string | null;
                    date: string | null;
                    deleted_at: string | null;
                    description: string | null;
                    duplicate_of_id: string | null;
                    extended_description: string | null;
                    id: string;
                    merchant_category_code: string | null;
                    merchant_id: string | null;
                    merchant_name: string | null;
                    merchant_rule_id: string | null;
                    merchant_rule_version: string | null;
                    observed_at: string;
                    payload: Json;
                    reference: string | null;
                    remote_id: string;
                    source_category_id: string | null;
                    status: string | null;
                    user_redbark_id: string;
                };
                Insert: {
                    account_id: string;
                    amount?: number | null;
                    category_id?: string | null;
                    changed_at: string;
                    currency?: string | null;
                    date?: string | null;
                    deleted_at?: string | null;
                    description?: string | null;
                    duplicate_of_id?: string | null;
                    extended_description?: string | null;
                    id?: string;
                    merchant_category_code?: string | null;
                    merchant_id?: string | null;
                    merchant_name?: string | null;
                    merchant_rule_id?: string | null;
                    merchant_rule_version?: string | null;
                    observed_at: string;
                    payload: Json;
                    reference?: string | null;
                    remote_id: string;
                    source_category_id?: string | null;
                    status?: string | null;
                    user_redbark_id: string;
                };
                Update: {
                    account_id?: string;
                    amount?: number | null;
                    category_id?: string | null;
                    changed_at?: string;
                    currency?: string | null;
                    date?: string | null;
                    deleted_at?: string | null;
                    description?: string | null;
                    duplicate_of_id?: string | null;
                    extended_description?: string | null;
                    id?: string;
                    merchant_category_code?: string | null;
                    merchant_id?: string | null;
                    merchant_name?: string | null;
                    merchant_rule_id?: string | null;
                    merchant_rule_version?: string | null;
                    observed_at?: string;
                    payload?: Json;
                    reference?: string | null;
                    remote_id?: string;
                    source_category_id?: string | null;
                    status?: string | null;
                    user_redbark_id?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "redbark_transaction_duplicate_owner_fk";
                        columns: ["user_redbark_id", "duplicate_of_id"];
                        isOneToOne: false;
                        referencedRelation: "redbark_transaction";
                        referencedColumns: ["user_redbark_id", "id"];
                    },
                    {
                        foreignKeyName: "redbark_transaction_merchant_id_fkey";
                        columns: ["merchant_id"];
                        isOneToOne: false;
                        referencedRelation: "merchant";
                        referencedColumns: ["id"];
                    },
                    {
                        foreignKeyName: "redbark_transaction_user_redbark_id_account_id_fkey";
                        columns: ["user_redbark_id", "account_id"];
                        isOneToOne: false;
                        referencedRelation: "redbark_account";
                        referencedColumns: ["user_redbark_id", "id"];
                    },
                    {
                        foreignKeyName: "redbark_transaction_user_redbark_id_account_id_fkey";
                        columns: ["user_redbark_id", "account_id"];
                        isOneToOne: false;
                        referencedRelation: "redbark_accounts";
                        referencedColumns: ["user_redbark_id", "id"];
                    },
                    {
                        foreignKeyName: "redbark_transaction_user_redbark_id_category_id_fkey";
                        columns: ["user_redbark_id", "category_id"];
                        isOneToOne: false;
                        referencedRelation: "redbark_category";
                        referencedColumns: ["user_redbark_id", "id"];
                    },
                    {
                        foreignKeyName: "redbark_transaction_user_redbark_id_fkey";
                        columns: ["user_redbark_id"];
                        isOneToOne: false;
                        referencedRelation: "user_redbark";
                        referencedColumns: ["id"];
                    },
                ];
            };
            rental_income: {
                Row: {
                    amount: number;
                    created_at: string;
                    currency: string;
                    deleted_at: string | null;
                    end_date: string | null;
                    frequency: string;
                    id: string;
                    linked_account: string | null;
                    name: string;
                    next_due: string;
                    payment_provider: string | null;
                    payment_start_date: string | null;
                    property_id: string;
                    start_date: string;
                    user: string;
                };
                Insert: {
                    amount: number;
                    created_at?: string;
                    currency: string;
                    deleted_at?: string | null;
                    end_date?: string | null;
                    frequency: string;
                    id?: string;
                    linked_account?: string | null;
                    name: string;
                    next_due: string;
                    payment_provider?: string | null;
                    payment_start_date?: string | null;
                    property_id: string;
                    start_date: string;
                    user: string;
                };
                Update: {
                    amount?: number;
                    created_at?: string;
                    currency?: string;
                    deleted_at?: string | null;
                    end_date?: string | null;
                    frequency?: string;
                    id?: string;
                    linked_account?: string | null;
                    name?: string;
                    next_due?: string;
                    payment_provider?: string | null;
                    payment_start_date?: string | null;
                    property_id?: string;
                    start_date?: string;
                    user?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "rental_income_linked_account_fkey";
                        columns: ["user", "linked_account"];
                        isOneToOne: false;
                        referencedRelation: "bank_account_dto";
                        referencedColumns: ["user", "id"];
                    },
                    {
                        foreignKeyName: "rental_income_linked_account_fkey";
                        columns: ["user", "linked_account"];
                        isOneToOne: false;
                        referencedRelation: "income_account_dto";
                        referencedColumns: ["user", "id"];
                    },
                    {
                        foreignKeyName: "rental_income_linked_account_fkey";
                        columns: ["user", "linked_account"];
                        isOneToOne: false;
                        referencedRelation: "redbark_account";
                        referencedColumns: ["user", "id"];
                    },
                    {
                        foreignKeyName: "rental_income_property_id_fkey";
                        columns: ["user", "property_id"];
                        isOneToOne: false;
                        referencedRelation: "income_property_dto";
                        referencedColumns: ["user", "id"];
                    },
                    {
                        foreignKeyName: "rental_income_property_id_fkey";
                        columns: ["user", "property_id"];
                        isOneToOne: false;
                        referencedRelation: "property";
                        referencedColumns: ["user", "id"];
                    },
                    {
                        foreignKeyName: "rental_income_user_fkey";
                        columns: ["user"];
                        isOneToOne: false;
                        referencedRelation: "User";
                        referencedColumns: ["id"];
                    },
                ];
            };
            Session: {
                Row: {
                    createdAt: string;
                    expires: string;
                    sessionToken: string;
                    updatedAt: string;
                    userId: string;
                };
                Insert: {
                    createdAt?: string;
                    expires: string;
                    sessionToken: string;
                    updatedAt?: string;
                    userId: string;
                };
                Update: {
                    createdAt?: string;
                    expires?: string;
                    sessionToken?: string;
                    updatedAt?: string;
                    userId?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "Session_userId_fkey";
                        columns: ["userId"];
                        isOneToOne: false;
                        referencedRelation: "User";
                        referencedColumns: ["id"];
                    },
                ];
            };
            stripe_attempt: {
                Row: {
                    created_at: string;
                    id: string;
                    kind: string;
                    user: string;
                };
                Insert: {
                    created_at?: string;
                    id?: string;
                    kind: string;
                    user: string;
                };
                Update: {
                    created_at?: string;
                    id?: string;
                    kind?: string;
                    user?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "stripe_attempt_user_fkey";
                        columns: ["user"];
                        isOneToOne: false;
                        referencedRelation: "User";
                        referencedColumns: ["id"];
                    },
                ];
            };
            stripe_connection: {
                Row: {
                    disabled_at: string | null;
                    failure_count: number;
                    id: string;
                    last_error_code: string | null;
                    last_success_at: string | null;
                    lease_token: string | null;
                    lease_until: string | null;
                    livemode: boolean;
                    name: string;
                    next_sync_at: string;
                    remote_id: string;
                    sync_cursor: string | null;
                    sync_from: number;
                    sync_until: number | null;
                    user: string;
                };
                Insert: {
                    disabled_at?: string | null;
                    failure_count?: number;
                    id?: string;
                    last_error_code?: string | null;
                    last_success_at?: string | null;
                    lease_token?: string | null;
                    lease_until?: string | null;
                    livemode: boolean;
                    name: string;
                    next_sync_at?: string;
                    remote_id: string;
                    sync_cursor?: string | null;
                    sync_from?: number;
                    sync_until?: number | null;
                    user: string;
                };
                Update: {
                    disabled_at?: string | null;
                    failure_count?: number;
                    id?: string;
                    last_error_code?: string | null;
                    last_success_at?: string | null;
                    lease_token?: string | null;
                    lease_until?: string | null;
                    livemode?: boolean;
                    name?: string;
                    next_sync_at?: string;
                    remote_id?: string;
                    sync_cursor?: string | null;
                    sync_from?: number;
                    sync_until?: number | null;
                    user?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "stripe_connection_user_fkey";
                        columns: ["user"];
                        isOneToOne: false;
                        referencedRelation: "User";
                        referencedColumns: ["id"];
                    },
                ];
            };
            stripe_transaction: {
                Row: {
                    amount: number;
                    connection_id: string;
                    currency: string;
                    customer_id: string | null;
                    date: string;
                    description: string;
                    fee: number;
                    id: string;
                    metadata: Json;
                    net: number;
                    observed_at: string;
                    remote_id: string;
                    reporting_category: string;
                    related_source_id: string | null;
                    source_id: string | null;
                    status: string;
                    type: string;
                    user: string;
                };
                Insert: {
                    amount: number;
                    connection_id: string;
                    currency: string;
                    customer_id?: string | null;
                    date: string;
                    description: string;
                    fee: number;
                    id?: string;
                    metadata?: Json;
                    net: number;
                    observed_at?: string;
                    remote_id: string;
                    reporting_category: string;
                    related_source_id?: string | null;
                    source_id?: string | null;
                    status: string;
                    type: string;
                    user: string;
                };
                Update: {
                    amount?: number;
                    connection_id?: string;
                    currency?: string;
                    customer_id?: string | null;
                    date?: string;
                    description?: string;
                    fee?: number;
                    id?: string;
                    metadata?: Json;
                    net?: number;
                    observed_at?: string;
                    remote_id?: string;
                    reporting_category?: string;
                    related_source_id?: string | null;
                    source_id?: string | null;
                    status?: string;
                    type?: string;
                    user?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "stripe_transaction_user_connection_id_fkey";
                        columns: ["user", "connection_id"];
                        isOneToOne: false;
                        referencedRelation: "income_stripe_dto";
                        referencedColumns: ["user", "id"];
                    },
                    {
                        foreignKeyName: "stripe_transaction_user_connection_id_fkey";
                        columns: ["user", "connection_id"];
                        isOneToOne: false;
                        referencedRelation: "stripe_connection";
                        referencedColumns: ["user", "id"];
                    },
                    {
                        foreignKeyName: "stripe_transaction_user_fkey";
                        columns: ["user"];
                        isOneToOne: false;
                        referencedRelation: "User";
                        referencedColumns: ["id"];
                    },
                ];
            };
            super_account: {
                Row: {
                    balance: number;
                    balance_date: string;
                    created_at: string;
                    currency: string;
                    id: string;
                    name: string;
                    user: string;
                };
                Insert: {
                    balance: number;
                    balance_date: string;
                    created_at?: string;
                    currency?: string;
                    id?: string;
                    name: string;
                    user: string;
                };
                Update: {
                    balance?: number;
                    balance_date?: string;
                    created_at?: string;
                    currency?: string;
                    id?: string;
                    name?: string;
                    user?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "super_account_user_fkey";
                        columns: ["user"];
                        isOneToOne: false;
                        referencedRelation: "User";
                        referencedColumns: ["id"];
                    },
                ];
            };
            super_contribution: {
                Row: {
                    account_id: string;
                    amount: number;
                    created_at: string;
                    date: string;
                    id: string;
                    tax: number;
                    type: string;
                    user: string;
                };
                Insert: {
                    account_id: string;
                    amount: number;
                    created_at?: string;
                    date: string;
                    id?: string;
                    tax: number;
                    type: string;
                    user: string;
                };
                Update: {
                    account_id?: string;
                    amount?: number;
                    created_at?: string;
                    date?: string;
                    id?: string;
                    tax?: number;
                    type?: string;
                    user?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "super_contribution_user_account_id_fkey";
                        columns: ["user", "account_id"];
                        isOneToOne: false;
                        referencedRelation: "super_account";
                        referencedColumns: ["user", "id"];
                    },
                    {
                        foreignKeyName: "super_contribution_user_account_id_fkey";
                        columns: ["user", "account_id"];
                        isOneToOne: false;
                        referencedRelation: "super_account_dto";
                        referencedColumns: ["user", "id"];
                    },
                    {
                        foreignKeyName: "super_contribution_user_fkey";
                        columns: ["user"];
                        isOneToOne: false;
                        referencedRelation: "User";
                        referencedColumns: ["id"];
                    },
                ];
            };
            trade: {
                Row: {
                    created_at: string;
                    date: string;
                    fees: number;
                    holding_id: string;
                    id: string;
                    price: number;
                    side: string;
                    units: number;
                    user: string;
                };
                Insert: {
                    created_at?: string;
                    date: string;
                    fees: number;
                    holding_id: string;
                    id?: string;
                    price: number;
                    side: string;
                    units: number;
                    user: string;
                };
                Update: {
                    created_at?: string;
                    date?: string;
                    fees?: number;
                    holding_id?: string;
                    id?: string;
                    price?: number;
                    side?: string;
                    units?: number;
                    user?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "trade_user_fkey";
                        columns: ["user"];
                        isOneToOne: false;
                        referencedRelation: "User";
                        referencedColumns: ["id"];
                    },
                    {
                        foreignKeyName: "trade_user_holding_id_fkey";
                        columns: ["user", "holding_id"];
                        isOneToOne: false;
                        referencedRelation: "holding";
                        referencedColumns: ["user", "id"];
                    },
                    {
                        foreignKeyName: "trade_user_holding_id_fkey";
                        columns: ["user", "holding_id"];
                        isOneToOne: false;
                        referencedRelation: "holding_dto";
                        referencedColumns: ["user", "id"];
                    },
                ];
            };
            transaction_annotation: {
                Row: {
                    budget_id: string | null;
                    account_id: string;
                    category: string;
                    id: string;
                    is_transfer: boolean;
                    note: string;
                    transaction_id: string;
                    updated_at: string;
                    user: string;
                    user_redbark_id: string;
                };
                Insert: {
                    budget_id?: string | null;
                    account_id: string;
                    category: string;
                    id?: string;
                    is_transfer?: boolean;
                    note?: string;
                    transaction_id: string;
                    updated_at?: string;
                    user: string;
                    user_redbark_id: string;
                };
                Update: {
                    budget_id?: string | null;
                    account_id?: string;
                    category?: string;
                    id?: string;
                    is_transfer?: boolean;
                    note?: string;
                    transaction_id?: string;
                    updated_at?: string;
                    user?: string;
                    user_redbark_id?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "transaction_annotation_budget_id_fkey";
                        columns: ["user", "budget_id"];
                        isOneToOne: false;
                        referencedRelation: "budget";
                        referencedColumns: ["user", "id"];
                    },
                    {
                        foreignKeyName: "transaction_annotation_owner_fkey";
                        columns: ["user", "user_redbark_id"];
                        isOneToOne: false;
                        referencedRelation: "user_redbark";
                        referencedColumns: ["user", "id"];
                    },
                    {
                        foreignKeyName: "transaction_annotation_transaction_fkey";
                        columns: [
                            "user_redbark_id",
                            "account_id",
                            "transaction_id",
                        ];
                        isOneToOne: false;
                        referencedRelation: "redbark_transaction";
                        referencedColumns: [
                            "user_redbark_id",
                            "account_id",
                            "id",
                        ];
                    },
                    {
                        foreignKeyName: "transaction_annotation_transaction_fkey";
                        columns: [
                            "user_redbark_id",
                            "account_id",
                            "transaction_id",
                        ];
                        isOneToOne: false;
                        referencedRelation: "redbark_transactions";
                        referencedColumns: [
                            "user_redbark_id",
                            "account_id",
                            "id",
                        ];
                    },
                    {
                        foreignKeyName: "transaction_annotation_user_fkey";
                        columns: ["user"];
                        isOneToOne: false;
                        referencedRelation: "User";
                        referencedColumns: ["id"];
                    },
                ];
            };
            transaction_category: {
                Row: {
                    active: boolean;
                    colour: string | null;
                    group_name: string;
                    group_position: number;
                    icon: string | null;
                    id: string;
                    name: string;
                    position: number;
                };
                Insert: {
                    active?: boolean;
                    colour?: string | null;
                    group_name: string;
                    group_position: number;
                    icon?: string | null;
                    id: string;
                    name: string;
                    position: number;
                };
                Update: {
                    active?: boolean;
                    colour?: string | null;
                    group_name?: string;
                    group_position?: number;
                    icon?: string | null;
                    id?: string;
                    name?: string;
                    position?: number;
                };
                Relationships: [];
            };
            transaction_rule: {
                Row: {
                    category: string;
                    conditions: Json | null;
                    created_at: string;
                    direction: string;
                    enabled: boolean;
                    id: string;
                    is_transfer: boolean;
                    name: string;
                    pattern: string;
                    user: string;
                };
                Insert: {
                    category: string;
                    conditions?: Json | null;
                    created_at?: string;
                    direction?: string;
                    enabled?: boolean;
                    id?: string;
                    is_transfer?: boolean;
                    name: string;
                    pattern: string;
                    user: string;
                };
                Update: {
                    category?: string;
                    conditions?: Json | null;
                    created_at?: string;
                    direction?: string;
                    enabled?: boolean;
                    id?: string;
                    is_transfer?: boolean;
                    name?: string;
                    pattern?: string;
                    user?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "transaction_rule_user_fkey";
                        columns: ["user"];
                        isOneToOne: false;
                        referencedRelation: "User";
                        referencedColumns: ["id"];
                    },
                ];
            };
            User: {
                Row: {
                    createdAt: string;
                    currency: string | null;
                    email: string;
                    emailVerified: string | null;
                    id: string;
                    image: string | null;
                    name: string | null;
                    password: string | null;
                    redbark_api_key: string | null;
                    updatedAt: string;
                    username: string;
                    year_of_birth: number | null;
                };
                Insert: {
                    createdAt?: string;
                    currency?: string | null;
                    email: string;
                    emailVerified?: string | null;
                    id: string;
                    image?: string | null;
                    name?: string | null;
                    password?: string | null;
                    redbark_api_key?: string | null;
                    updatedAt?: string;
                    username: string;
                    year_of_birth?: number | null;
                };
                Update: {
                    createdAt?: string;
                    currency?: string | null;
                    email?: string;
                    emailVerified?: string | null;
                    id?: string;
                    image?: string | null;
                    name?: string | null;
                    password?: string | null;
                    redbark_api_key?: string | null;
                    updatedAt?: string;
                    username?: string;
                    year_of_birth?: number | null;
                };
                Relationships: [];
            };
            user_preferences: {
                Row: {
                    financial_year_start_month: number;
                    financial_year_start_day: number;
                    financial_calendar_timezone: string | null;
                    whats_new_last_seen_version: string | null;
                    asset_alloc_cash: number;
                    asset_alloc_crypto: number;
                    asset_alloc_etf: number;
                    asset_alloc_securities: number;
                    assumed_securities_market_return: number;
                    au_capital_gains_long_term_tax_rate: number | null;
                    au_capital_gains_short_term_tax_rate: number | null;
                    au_income_tax_rate:
                        | Database["public"]["Enums"]["au_tax_brackets"]
                        | null;
                    au_medicare_exemption: Database["public"]["Enums"]["au_medicare_exemption_type"];
                    au_mls_surcharge_payable: boolean;
                    au_tax_nonresident: boolean;
                    au_tax_working_holiday_maker: boolean;
                    cash_savings_target: number | null;
                    crypto_pricing_source:
                        | Database["public"]["Enums"]["crypto_price_source"]
                        | null;
                    crypto_trans_fee: number | null;
                    emergency_fund_months: number | null;
                    eoy_cash_goal: number | null;
                    is_has_private_health: boolean | null;
                    is_stripe_integration_enabled: boolean;
                    modified_at: string;
                    start_of_week: number;
                    stripe_api_key: string | null;
                    use_historical_loan_rate_scenarios: boolean;
                    user: string;
                };
                Insert: {
                    whats_new_last_seen_version?: string | null;
                    financial_year_start_month?: number;
                    financial_year_start_day?: number;
                    financial_calendar_timezone?: string | null;
                    asset_alloc_cash?: number;
                    asset_alloc_crypto?: number;
                    asset_alloc_etf?: number;
                    asset_alloc_securities?: number;
                    assumed_securities_market_return?: number;
                    au_capital_gains_long_term_tax_rate?: number | null;
                    au_capital_gains_short_term_tax_rate?: number | null;
                    au_income_tax_rate?:
                        | Database["public"]["Enums"]["au_tax_brackets"]
                        | null;
                    au_medicare_exemption?: Database["public"]["Enums"]["au_medicare_exemption_type"];
                    au_mls_surcharge_payable?: boolean;
                    au_tax_nonresident?: boolean;
                    au_tax_working_holiday_maker?: boolean;
                    cash_savings_target?: number | null;
                    crypto_pricing_source?:
                        | Database["public"]["Enums"]["crypto_price_source"]
                        | null;
                    crypto_trans_fee?: number | null;
                    emergency_fund_months?: number | null;
                    eoy_cash_goal?: number | null;
                    is_has_private_health?: boolean | null;
                    is_stripe_integration_enabled?: boolean;
                    modified_at?: string;
                    start_of_week?: number;
                    stripe_api_key?: string | null;
                    use_historical_loan_rate_scenarios?: boolean;
                    user: string;
                };
                Update: {
                    whats_new_last_seen_version?: string | null;
                    financial_year_start_month?: number;
                    financial_year_start_day?: number;
                    financial_calendar_timezone?: string | null;
                    asset_alloc_cash?: number;
                    asset_alloc_crypto?: number;
                    asset_alloc_etf?: number;
                    asset_alloc_securities?: number;
                    assumed_securities_market_return?: number;
                    au_capital_gains_long_term_tax_rate?: number | null;
                    au_capital_gains_short_term_tax_rate?: number | null;
                    au_income_tax_rate?:
                        | Database["public"]["Enums"]["au_tax_brackets"]
                        | null;
                    au_medicare_exemption?: Database["public"]["Enums"]["au_medicare_exemption_type"];
                    au_mls_surcharge_payable?: boolean;
                    au_tax_nonresident?: boolean;
                    au_tax_working_holiday_maker?: boolean;
                    cash_savings_target?: number | null;
                    crypto_pricing_source?:
                        | Database["public"]["Enums"]["crypto_price_source"]
                        | null;
                    crypto_trans_fee?: number | null;
                    emergency_fund_months?: number | null;
                    eoy_cash_goal?: number | null;
                    is_has_private_health?: boolean | null;
                    is_stripe_integration_enabled?: boolean;
                    modified_at?: string;
                    start_of_week?: number;
                    stripe_api_key?: string | null;
                    use_historical_loan_rate_scenarios?: boolean;
                    user?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "user_preferences_user_fkey";
                        columns: ["user"];
                        isOneToOne: true;
                        referencedRelation: "User";
                        referencedColumns: ["id"];
                    },
                ];
            };
            user_redbark: {
                Row: {
                    api_version: string | null;
                    billing: Json | null;
                    created_at: string;
                    entitlements: Json | null;
                    id: string;
                    last_synced_at: string | null;
                    limits: Json | null;
                    modified_at: string | null;
                    observed_at: string | null;
                    payload: Json | null;
                    plan: string | null;
                    remote_id: string;
                    status: string | null;
                    timezone: string | null;
                    user: string;
                };
                Insert: {
                    api_version?: string | null;
                    billing?: Json | null;
                    created_at?: string;
                    entitlements?: Json | null;
                    id?: string;
                    last_synced_at?: string | null;
                    limits?: Json | null;
                    modified_at?: string | null;
                    observed_at?: string | null;
                    payload?: Json | null;
                    plan?: string | null;
                    remote_id: string;
                    status?: string | null;
                    timezone?: string | null;
                    user: string;
                };
                Update: {
                    api_version?: string | null;
                    billing?: Json | null;
                    created_at?: string;
                    entitlements?: Json | null;
                    id?: string;
                    last_synced_at?: string | null;
                    limits?: Json | null;
                    modified_at?: string | null;
                    observed_at?: string | null;
                    payload?: Json | null;
                    plan?: string | null;
                    remote_id?: string;
                    status?: string | null;
                    timezone?: string | null;
                    user?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "user_redbark_user_fkey";
                        columns: ["user"];
                        isOneToOne: false;
                        referencedRelation: "User";
                        referencedColumns: ["id"];
                    },
                ];
            };
            user_role: {
                Row: {
                    role: string;
                    updated_at: string;
                    user: string;
                };
                Insert: {
                    role?: string;
                    updated_at?: string;
                    user: string;
                };
                Update: {
                    role?: string;
                    updated_at?: string;
                    user?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "user_role_user_fkey";
                        columns: ["user"];
                        isOneToOne: true;
                        referencedRelation: "User";
                        referencedColumns: ["id"];
                    },
                ];
            };
            vehicle: {
                Row: {
                    added_value_accessories: number | null;
                    average_annual_kms: number | null;
                    build_year: number | null;
                    colour: string | null;
                    condition: number | null;
                    created_at: string;
                    currency: string;
                    current_value: number;
                    deleted_at: string | null;
                    garaging_state: string | null;
                    id: string;
                    image: string | null;
                    insurance_linked_budget: string | null;
                    is_manage_value: boolean | null;
                    loan_linked_liability: string | null;
                    make: string | null;
                    model: string | null;
                    model_year: number | null;
                    modified_at: string | null;
                    name: string | null;
                    purchase_value: number;
                    registration_linked_budget: string | null;
                    registration_number: string | null;
                    registration_state: string | null;
                    servicing_linked_budget: string | null;
                    user: string;
                    valuation_date: string | null;
                    vin: string | null;
                    wealth_current_value: number | null;
                    wealth_purchase_value: number | null;
                };
                Insert: {
                    added_value_accessories?: number | null;
                    average_annual_kms?: number | null;
                    build_year?: number | null;
                    colour?: string | null;
                    condition?: number | null;
                    created_at?: string;
                    currency?: string;
                    current_value: number;
                    deleted_at?: string | null;
                    garaging_state?: string | null;
                    id?: string;
                    image?: string | null;
                    insurance_linked_budget?: string | null;
                    is_manage_value?: boolean | null;
                    loan_linked_liability?: string | null;
                    make?: string | null;
                    model?: string | null;
                    model_year?: number | null;
                    modified_at?: string | null;
                    name?: string | null;
                    purchase_value: number;
                    registration_linked_budget?: string | null;
                    registration_number?: string | null;
                    registration_state?: string | null;
                    servicing_linked_budget?: string | null;
                    user: string;
                    valuation_date?: string | null;
                    vin?: string | null;
                    wealth_current_value?: number | null;
                    wealth_purchase_value?: number | null;
                };
                Update: {
                    added_value_accessories?: number | null;
                    average_annual_kms?: number | null;
                    build_year?: number | null;
                    colour?: string | null;
                    condition?: number | null;
                    created_at?: string;
                    currency?: string;
                    current_value?: number;
                    deleted_at?: string | null;
                    garaging_state?: string | null;
                    id?: string;
                    image?: string | null;
                    insurance_linked_budget?: string | null;
                    is_manage_value?: boolean | null;
                    loan_linked_liability?: string | null;
                    make?: string | null;
                    model?: string | null;
                    model_year?: number | null;
                    modified_at?: string | null;
                    name?: string | null;
                    purchase_value?: number;
                    registration_linked_budget?: string | null;
                    registration_number?: string | null;
                    registration_state?: string | null;
                    servicing_linked_budget?: string | null;
                    user?: string;
                    valuation_date?: string | null;
                    vin?: string | null;
                    wealth_current_value?: number | null;
                    wealth_purchase_value?: number | null;
                };
                Relationships: [
                    {
                        foreignKeyName: "vehicle_insurance_linked_budget_fkey";
                        columns: ["user", "insurance_linked_budget"];
                        isOneToOne: false;
                        referencedRelation: "budget";
                        referencedColumns: ["user", "id"];
                    },
                    {
                        foreignKeyName: "vehicle_insurance_linked_budget_fkey";
                        columns: ["user", "insurance_linked_budget"];
                        isOneToOne: false;
                        referencedRelation: "budget_dto";
                        referencedColumns: ["user", "id"];
                    },
                    {
                        foreignKeyName: "vehicle_loan_linked_liability_fkey";
                        columns: ["user", "loan_linked_liability"];
                        isOneToOne: false;
                        referencedRelation: "liability";
                        referencedColumns: ["user", "id"];
                    },
                    {
                        foreignKeyName: "vehicle_loan_linked_liability_fkey";
                        columns: ["user", "loan_linked_liability"];
                        isOneToOne: false;
                        referencedRelation: "liability_dto";
                        referencedColumns: ["user", "id"];
                    },
                    {
                        foreignKeyName: "vehicle_registration_linked_budget_fkey";
                        columns: ["user", "registration_linked_budget"];
                        isOneToOne: false;
                        referencedRelation: "budget";
                        referencedColumns: ["user", "id"];
                    },
                    {
                        foreignKeyName: "vehicle_registration_linked_budget_fkey";
                        columns: ["user", "registration_linked_budget"];
                        isOneToOne: false;
                        referencedRelation: "budget_dto";
                        referencedColumns: ["user", "id"];
                    },
                    {
                        foreignKeyName: "vehicle_servicing_linked_budget_fkey";
                        columns: ["user", "servicing_linked_budget"];
                        isOneToOne: false;
                        referencedRelation: "budget";
                        referencedColumns: ["user", "id"];
                    },
                    {
                        foreignKeyName: "vehicle_servicing_linked_budget_fkey";
                        columns: ["user", "servicing_linked_budget"];
                        isOneToOne: false;
                        referencedRelation: "budget_dto";
                        referencedColumns: ["user", "id"];
                    },
                    {
                        foreignKeyName: "vehicle_user_fkey";
                        columns: ["user"];
                        isOneToOne: false;
                        referencedRelation: "User";
                        referencedColumns: ["id"];
                    },
                ];
            };
            VerificationToken: {
                Row: {
                    expires: string;
                    identifier: string;
                    token: string;
                };
                Insert: {
                    expires: string;
                    identifier: string;
                    token: string;
                };
                Update: {
                    expires?: string;
                    identifier?: string;
                    token?: string;
                };
                Relationships: [];
            };
            wealth_goal: {
                Row: {
                    created_at: string;
                    currency: string;
                    deleted_at: string | null;
                    id: string;
                    name: string;
                    saved_amount: number;
                    target_amount: number;
                    target_date: string | null;
                    user: string;
                };
                Insert: {
                    created_at?: string;
                    currency?: string;
                    deleted_at?: string | null;
                    id?: string;
                    name: string;
                    saved_amount: number;
                    target_amount: number;
                    target_date?: string | null;
                    user: string;
                };
                Update: {
                    created_at?: string;
                    currency?: string;
                    deleted_at?: string | null;
                    id?: string;
                    name?: string;
                    saved_amount?: number;
                    target_amount?: number;
                    target_date?: string | null;
                    user?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "wealth_goal_user_fkey";
                        columns: ["user"];
                        isOneToOne: false;
                        referencedRelation: "User";
                        referencedColumns: ["id"];
                    },
                ];
            };
            wealth_planning: {
                Row: {
                    annual_expenses: number;
                    annual_income: number;
                    currency: string;
                    current_age: number;
                    expected_return: number;
                    include_super: boolean;
                    inflation: number;
                    retirement_age: number;
                    updated_at: string;
                    user: string;
                    withdrawal_rate: number;
                };
                Insert: {
                    annual_expenses: number;
                    annual_income: number;
                    currency?: string;
                    current_age: number;
                    expected_return: number;
                    include_super: boolean;
                    inflation: number;
                    retirement_age: number;
                    updated_at?: string;
                    user: string;
                    withdrawal_rate: number;
                };
                Update: {
                    annual_expenses?: number;
                    annual_income?: number;
                    currency?: string;
                    current_age?: number;
                    expected_return?: number;
                    include_super?: boolean;
                    inflation?: number;
                    retirement_age?: number;
                    updated_at?: string;
                    user?: string;
                    withdrawal_rate?: number;
                };
                Relationships: [
                    {
                        foreignKeyName: "wealth_planning_user_fkey";
                        columns: ["user"];
                        isOneToOne: false;
                        referencedRelation: "User";
                        referencedColumns: ["id"];
                    },
                ];
            };
            wealth_request: {
                Row: {
                    command: Json;
                    created_at: string;
                    request_id: string;
                    result: Json;
                    user: string;
                };
                Insert: {
                    command: Json;
                    created_at?: string;
                    request_id: string;
                    result: Json;
                    user: string;
                };
                Update: {
                    command?: Json;
                    created_at?: string;
                    request_id?: string;
                    result?: Json;
                    user?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "wealth_request_user_fkey";
                        columns: ["user"];
                        isOneToOne: false;
                        referencedRelation: "User";
                        referencedColumns: ["id"];
                    },
                ];
            };
            wealth_snapshot: {
                Row: {
                    assets: number;
                    capture_kind: string;
                    created_at: string;
                    currency: string;
                    date: string;
                    details: Json | null;
                    excluded_currencies: string[];
                    id: string;
                    incomplete: boolean;
                    liabilities: number;
                    net_worth: number | null;
                    super: number;
                    user: string;
                };
                Insert: {
                    assets: number;
                    capture_kind?: string;
                    created_at?: string;
                    currency?: string;
                    date: string;
                    details?: Json | null;
                    excluded_currencies: string[];
                    id?: string;
                    incomplete: boolean;
                    liabilities: number;
                    net_worth?: number | null;
                    super: number;
                    user: string;
                };
                Update: {
                    assets?: number;
                    capture_kind?: string;
                    created_at?: string;
                    currency?: string;
                    date?: string;
                    details?: Json | null;
                    excluded_currencies?: string[];
                    id?: string;
                    incomplete?: boolean;
                    liabilities?: number;
                    net_worth?: number | null;
                    super?: number;
                    user?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "wealth_snapshot_user_fkey";
                        columns: ["user"];
                        isOneToOne: false;
                        referencedRelation: "User";
                        referencedColumns: ["id"];
                    },
                ];
            };
            wealth_snapshot_job: {
                Row: {
                    error_code: string | null;
                    last_attempt_at: string;
                    snapshot_date: string;
                    status: string;
                    user: string;
                };
                Insert: {
                    error_code?: string | null;
                    last_attempt_at: string;
                    snapshot_date: string;
                    status: string;
                    user: string;
                };
                Update: {
                    error_code?: string | null;
                    last_attempt_at?: string;
                    snapshot_date?: string;
                    status?: string;
                    user?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "wealth_snapshot_job_user_fkey";
                        columns: ["user"];
                        isOneToOne: true;
                        referencedRelation: "User";
                        referencedColumns: ["id"];
                    },
                ];
            };
        };
        Views: {
            asset_dto: {
                Row: {
                    data: Json | null;
                    id: string | null;
                    user: string | null;
                };
                Relationships: [];
            };
            asset_valuation_dto: {
                Row: {
                    data: Json | null;
                    id: string | null;
                    user: string | null;
                };
                Relationships: [
                    {
                        foreignKeyName: "asset_valuation_user_fkey";
                        columns: ["user"];
                        isOneToOne: false;
                        referencedRelation: "User";
                        referencedColumns: ["id"];
                    },
                ];
            };
            bank_account_dto: {
                Row: {
                    data: Json | null;
                    id: string | null;
                    user: string | null;
                };
                Relationships: [
                    {
                        foreignKeyName: "redbark_account_user_fkey";
                        columns: ["user"];
                        isOneToOne: false;
                        referencedRelation: "User";
                        referencedColumns: ["id"];
                    },
                ];
            };
            budget_dto: {
                Row: {
                    data: Json | null;
                    id: string | null;
                    user: string | null;
                };
                Insert: {
                    data?: never;
                    id?: string | null;
                    user?: string | null;
                };
                Update: {
                    data?: never;
                    id?: string | null;
                    user?: string | null;
                };
                Relationships: [
                    {
                        foreignKeyName: "budget_user_fkey";
                        columns: ["user"];
                        isOneToOne: false;
                        referencedRelation: "User";
                        referencedColumns: ["id"];
                    },
                ];
            };
            dividend_dto: {
                Row: {
                    data: Json | null;
                    id: string | null;
                    user: string | null;
                };
                Relationships: [
                    {
                        foreignKeyName: "dividend_user_fkey";
                        columns: ["user"];
                        isOneToOne: false;
                        referencedRelation: "User";
                        referencedColumns: ["id"];
                    },
                ];
            };
            holding_dto: {
                Row: {
                    data: Json | null;
                    id: string | null;
                    user: string | null;
                };
                Insert: {
                    data?: never;
                    id?: string | null;
                    user?: string | null;
                };
                Update: {
                    data?: never;
                    id?: string | null;
                    user?: string | null;
                };
                Relationships: [
                    {
                        foreignKeyName: "holding_user_fkey";
                        columns: ["user"];
                        isOneToOne: false;
                        referencedRelation: "User";
                        referencedColumns: ["id"];
                    },
                ];
            };
            income_account_dto: {
                Row: {
                    data: Json | null;
                    deleted_at: string | null;
                    id: string | null;
                    user: string | null;
                };
                Relationships: [
                    {
                        foreignKeyName: "redbark_account_user_fkey";
                        columns: ["user"];
                        isOneToOne: false;
                        referencedRelation: "User";
                        referencedColumns: ["id"];
                    },
                ];
            };
            income_employer_dto: {
                Row: {
                    data: Json | null;
                    id: string | null;
                    user: string | null;
                };
                Relationships: [];
            };
            income_employment_dto: {
                Row: {
                    data: Json | null;
                    deleted_at: string | null;
                    id: string | null;
                    user: string | null;
                };
                Relationships: [
                    {
                        foreignKeyName: "employment_user_fkey";
                        columns: ["user"];
                        isOneToOne: false;
                        referencedRelation: "User";
                        referencedColumns: ["id"];
                    },
                ];
            };
            income_property_dto: {
                Row: {
                    data: Json | null;
                    deleted_at: string | null;
                    id: string | null;
                    user: string | null;
                };
                Insert: {
                    data?: never;
                    deleted_at?: string | null;
                    id?: string | null;
                    user?: string | null;
                };
                Update: {
                    data?: never;
                    deleted_at?: string | null;
                    id?: string | null;
                    user?: string | null;
                };
                Relationships: [
                    {
                        foreignKeyName: "property_user_fkey";
                        columns: ["user"];
                        isOneToOne: false;
                        referencedRelation: "User";
                        referencedColumns: ["id"];
                    },
                ];
            };
            income_rental_dto: {
                Row: {
                    data: Json | null;
                    deleted_at: string | null;
                    id: string | null;
                    user: string | null;
                };
                Relationships: [
                    {
                        foreignKeyName: "rental_income_user_fkey";
                        columns: ["user"];
                        isOneToOne: false;
                        referencedRelation: "User";
                        referencedColumns: ["id"];
                    },
                ];
            };
            income_rule_dto: {
                Row: {
                    data: Json | null;
                    id: string | null;
                    user: string | null;
                };
                Insert: {
                    data?: never;
                    id?: string | null;
                    user?: string | null;
                };
                Update: {
                    data?: never;
                    id?: string | null;
                    user?: string | null;
                };
                Relationships: [
                    {
                        foreignKeyName: "income_rule_user_fkey";
                        columns: ["user"];
                        isOneToOne: false;
                        referencedRelation: "User";
                        referencedColumns: ["id"];
                    },
                ];
            };
            income_stripe_dto: {
                Row: {
                    data: Json | null;
                    id: string | null;
                    user: string | null;
                };
                Insert: {
                    data?: never;
                    id?: string | null;
                    user?: string | null;
                };
                Update: {
                    data?: never;
                    id?: string | null;
                    user?: string | null;
                };
                Relationships: [
                    {
                        foreignKeyName: "stripe_connection_user_fkey";
                        columns: ["user"];
                        isOneToOne: false;
                        referencedRelation: "User";
                        referencedColumns: ["id"];
                    },
                ];
            };
            liability_dto: {
                Row: {
                    data: Json | null;
                    id: string | null;
                    user: string | null;
                };
                Relationships: [
                    {
                        foreignKeyName: "liability_user_fkey";
                        columns: ["user"];
                        isOneToOne: false;
                        referencedRelation: "User";
                        referencedColumns: ["id"];
                    },
                ];
            };
            liability_payment_dto: {
                Row: {
                    data: Json | null;
                    id: string | null;
                    user: string | null;
                };
                Relationships: [
                    {
                        foreignKeyName: "liability_payment_user_fkey";
                        columns: ["user"];
                        isOneToOne: false;
                        referencedRelation: "User";
                        referencedColumns: ["id"];
                    },
                ];
            };
            redbark_accounts: {
                Row: {
                    changed_at: string | null;
                    id: string | null;
                    observed_at: string | null;
                    payload: Json | null;
                    source_account_id: string | null;
                    user_redbark_id: string | null;
                };
                Relationships: [];
            };
            redbark_consumer_health: {
                Row: {
                    failed: number | null;
                    finished_at: string | null;
                    id: string | null;
                    next_attempt_at: string | null;
                    pending: number | null;
                    rows_seen: number | null;
                    scheduled_hour: string | null;
                    skipped: number | null;
                    source_account_id: string | null;
                    started_at: string | null;
                    status: string | null;
                    task_count: number | null;
                };
                Relationships: [];
            };
            redbark_transactions: {
                Row: {
                    account_id: string | null;
                    changed_at: string | null;
                    date: string | null;
                    extended_description: string | null;
                    id: string | null;
                    merchant_category_code: string | null;
                    merchant_id: string | null;
                    merchant_identity: Json | null;
                    merchant_name: string | null;
                    observed_at: string | null;
                    payload: Json | null;
                    reference: string | null;
                    source_account_id: string | null;
                    status: string | null;
                    user_redbark_id: string | null;
                };
                Relationships: [
                    {
                        foreignKeyName: "redbark_transaction_merchant_id_fkey";
                        columns: ["merchant_id"];
                        isOneToOne: false;
                        referencedRelation: "merchant";
                        referencedColumns: ["id"];
                    },
                    {
                        foreignKeyName: "redbark_transaction_user_redbark_id_account_id_fkey";
                        columns: ["user_redbark_id", "account_id"];
                        isOneToOne: false;
                        referencedRelation: "redbark_account";
                        referencedColumns: ["user_redbark_id", "id"];
                    },
                    {
                        foreignKeyName: "redbark_transaction_user_redbark_id_account_id_fkey";
                        columns: ["user_redbark_id", "account_id"];
                        isOneToOne: false;
                        referencedRelation: "redbark_accounts";
                        referencedColumns: ["user_redbark_id", "id"];
                    },
                    {
                        foreignKeyName: "redbark_transaction_user_redbark_id_fkey";
                        columns: ["user_redbark_id"];
                        isOneToOne: false;
                        referencedRelation: "user_redbark";
                        referencedColumns: ["id"];
                    },
                ];
            };
            super_account_dto: {
                Row: {
                    data: Json | null;
                    id: string | null;
                    user: string | null;
                };
                Insert: {
                    data?: never;
                    id?: string | null;
                    user?: string | null;
                };
                Update: {
                    data?: never;
                    id?: string | null;
                    user?: string | null;
                };
                Relationships: [
                    {
                        foreignKeyName: "super_account_user_fkey";
                        columns: ["user"];
                        isOneToOne: false;
                        referencedRelation: "User";
                        referencedColumns: ["id"];
                    },
                ];
            };
            super_contribution_dto: {
                Row: {
                    data: Json | null;
                    id: string | null;
                    user: string | null;
                };
                Relationships: [
                    {
                        foreignKeyName: "super_contribution_user_fkey";
                        columns: ["user"];
                        isOneToOne: false;
                        referencedRelation: "User";
                        referencedColumns: ["id"];
                    },
                ];
            };
            trade_dto: {
                Row: {
                    data: Json | null;
                    id: string | null;
                    user: string | null;
                };
                Relationships: [
                    {
                        foreignKeyName: "trade_user_fkey";
                        columns: ["user"];
                        isOneToOne: false;
                        referencedRelation: "User";
                        referencedColumns: ["id"];
                    },
                ];
            };
            wealth_goal_dto: {
                Row: {
                    data: Json | null;
                    id: string | null;
                    user: string | null;
                };
                Insert: {
                    data?: never;
                    id?: string | null;
                    user?: string | null;
                };
                Update: {
                    data?: never;
                    id?: string | null;
                    user?: string | null;
                };
                Relationships: [
                    {
                        foreignKeyName: "wealth_goal_user_fkey";
                        columns: ["user"];
                        isOneToOne: false;
                        referencedRelation: "User";
                        referencedColumns: ["id"];
                    },
                ];
            };
            wealth_snapshot_dto: {
                Row: {
                    data: Json | null;
                    id: string | null;
                    user: string | null;
                };
                Insert: {
                    data?: never;
                    id?: string | null;
                    user?: string | null;
                };
                Update: {
                    data?: never;
                    id?: string | null;
                    user?: string | null;
                };
                Relationships: [
                    {
                        foreignKeyName: "wealth_snapshot_user_fkey";
                        columns: ["user"];
                        isOneToOne: false;
                        referencedRelation: "User";
                        referencedColumns: ["id"];
                    },
                ];
            };
        };
        Functions: {
            bytea_to_numeric: { Args: { b: string }; Returns: number };
            capture_liability_bank_observations: {
                Args: { loan_id: string };
                Returns: undefined;
            };
            generate_ulid: { Args: { prefix?: string }; Returns: string };
            income_candidates: {
                Args: {
                    p_currency: string;
                    p_from: string;
                    p_mode: string;
                    p_provider: string;
                    p_to: string;
                    p_user: string;
                };
                Returns: {
                    account_id: string;
                    account_name: string;
                    amount: number;
                    connection_id: string;
                    currency: string;
                    customer_id: string;
                    description: string;
                    fee: number;
                    kind: string;
                    metadata: Json;
                    net: number;
                    observed_at: string;
                    provider: string;
                    provider_account: string;
                    receipt_date: string;
                    transaction_id: string;
                }[];
            };
            income_checked_amount: { Args: { p_value: Json }; Returns: number };
            income_command: {
                Args: { p_command: Json; p_user: string };
                Returns: Json;
            };
            income_receipt_date: { Args: { p_value: string }; Returns: string };
            income_receipts: {
                Args: {
                    p_currency?: string;
                    p_from: string;
                    p_limit?: number;
                    p_mode?: string;
                    p_page?: number;
                    p_provider?: string;
                    p_to: string;
                    p_user: string;
                };
                Returns: Json;
            };
            income_require_owner: {
                Args: { p_user: string };
                Returns: undefined;
            };
            income_save_employer: {
                Args: { p_data: Json; p_user: string };
                Returns: string;
            };
            income_state: {
                Args: { p_limit?: number; p_page?: number; p_user: string };
                Returns: Json;
            };
            income_target_accepts: {
                Args: {
                    p_account: string;
                    p_currency: string;
                    p_id: string;
                    p_provider: string;
                    p_type: string;
                    p_user: string;
                };
                Returns: boolean;
            };
            loan_term_date: { Args: { value: string }; Returns: string };
            loan_term_decimal: {
                Args: { maximum: number; value: string };
                Returns: number;
            };
            merchant_enrichment: {
                Args: { p_action: string; p_data?: Json; p_owner: string };
                Returns: Json;
            };
            merchant_next_retry_at: {
                Args: { base_time: string };
                Returns: string;
            };
            merchant_safe_label: { Args: { value: string }; Returns: string };
            notification_claim: {
                Args: never;
                Returns: {
                    attempts: number;
                    available_at: string;
                    channel: string;
                    completed_at: string | null;
                    created_at: string;
                    dedupe_key: string;
                    device_id: string | null;
                    error_code: string | null;
                    event: string;
                    id: string;
                    lease_token: string | null;
                    lease_until: string | null;
                    payload: Json;
                    provider_id: string | null;
                    status: string;
                    user: string;
                }[];
                SetofOptions: {
                    from: "*";
                    to: "notification_delivery";
                    isOneToOne: false;
                    isSetofReturn: true;
                };
            };
            notification_digest: {
                Args: { p_month: string; p_user: string };
                Returns: Json;
            };
            notification_enqueue: {
                Args: {
                    p_channel: string;
                    p_device?: string;
                    p_event: string;
                    p_key: string;
                    p_payload: Json;
                    p_user: string;
                };
                Returns: boolean;
            };
            notification_finish: {
                Args: {
                    p_code?: string;
                    p_id: string;
                    p_lease: string;
                    p_provider?: string;
                    p_retry_seconds?: number;
                    p_status: string;
                };
                Returns: undefined;
            };
            notification_large_purchases: {
                Args: { p_day: string; p_threshold: number; p_user: string };
                Returns: Json;
            };
            notification_prune: { Args: never; Returns: undefined };
            notification_schedule_claim: {
                Args: never;
                Returns: {
                    config: Json;
                    discord_webhook: string | null;
                    enabled_at: string;
                    next_scan_at: string;
                    updated_at: string;
                    user: string;
                    version: number;
                }[];
                SetofOptions: {
                    from: "*";
                    to: "notification_preference";
                    isOneToOne: false;
                    isSetofReturn: true;
                };
            };
            notification_spending: {
                Args: { p_from: string; p_to: string; p_user: string };
                Returns: {
                    amount: number;
                    category: string;
                    currency: string;
                    day: string;
                    merchant: string;
                    observed_at: string;
                }[];
            };
            notification_user_command: {
                Args: { p_action: string; p_data: Json; p_user: string };
                Returns: undefined;
            };
            redbark_consumer: {
                Args: { p_action: string; p_data?: Json; p_owner: string };
                Returns: Json;
            };
            redbark_project_resource: {
                Args: {
                    p_link_id?: string;
                    r: Database["public"]["Tables"]["redbark_resource"]["Row"];
                };
                Returns: undefined;
            };
            stash_annotate_transaction: {
                Args: {
                    p_account: string;
                    p_category: string;
                    p_connection: string;
                    p_note: string;
                    p_transaction: string;
                    p_transfer: boolean;
                    p_user: string;
                };
                Returns: undefined;
            };
            stash_budget_tags_valid: {
                Args: { value: string[] };
                Returns: boolean;
            };
            stash_decide_recurring: {
                Args: {
                    p_amount: number;
                    p_currency: string;
                    p_decision: string;
                    p_direction: string;
                    p_due: string;
                    p_frequency: string;
                    p_key: string;
                    p_name: string;
                    p_user: string;
                };
                Returns: string;
            };
            stash_save_rule: {
                Args: {
                    p_category: string;
                    p_direction: string;
                    p_enabled: boolean;
                    p_id: string;
                    p_name: string;
                    p_pattern: string;
                    p_transfer: boolean;
                    p_user: string;
                };
                Returns: undefined;
            };
            stash_transaction_category_available: {
                Args: { p_name: string; p_user: string };
                Returns: boolean;
            };
            stash_transaction_category_names: {
                Args: { p_user: string };
                Returns: string[];
            };
            stash_transaction_feed: {
                Args: {
                    p_accounts?: string[];
                    p_direction?: string;
                    p_limit?: number;
                    p_page?: number;
                    p_search?: string;
                    p_selection?: Json;
                    p_user: string;
                };
                Returns: Json;
            };
            stash_transaction_feed_instant: {
                Args: { p_date: string };
                Returns: string;
            };
            stripe_authorize_attempt: {
                Args: { p_user: string };
                Returns: undefined;
            };
            stripe_cache_rows: {
                Args: {
                    p_connection: string;
                    p_lease: string;
                    p_pending_only?: boolean;
                    p_transactions: Json;
                };
                Returns: undefined;
            };
            stripe_checkpoint: {
                Args: {
                    p_complete?: boolean;
                    p_connection: string;
                    p_cursor?: string;
                    p_lease: string;
                    p_transactions: Json;
                };
                Returns: undefined;
            };
            stripe_claim: { Args: { p_limit?: number }; Returns: Json };
            stripe_connect: {
                Args: {
                    p_account_id: string;
                    p_encrypted_key: string;
                    p_livemode: boolean;
                    p_name: string;
                    p_user: string;
                };
                Returns: string;
            };
            stripe_disconnect: {
                Args: { p_connection: string; p_user: string };
                Returns: undefined;
            };
            stripe_fail: {
                Args: { p_code: string; p_connection: string; p_lease: string };
                Returns: undefined;
            };
            stripe_major: {
                Args: { p_amount: number; p_currency: string };
                Returns: number;
            };
            stripe_refresh_pending: {
                Args: {
                    p_connection: string;
                    p_lease: string;
                    p_transactions: Json;
                };
                Returns: undefined;
            };
            stripe_release: {
                Args: { p_connection: string; p_lease: string };
                Returns: undefined;
            };
            stripe_request_sync: {
                Args: { p_connection: string; p_user: string };
                Returns: undefined;
            };
            to_base32: { Args: { n: number; width: number }; Returns: string };
            transaction_rule_conditions_valid: {
                Args: { p_conditions: Json };
                Returns: boolean;
            };
            transaction_rule_matches: {
                Args: { p_conditions: Json; p_pattern: string; p_text: string };
                Returns: boolean;
            };
            valid_bank_loan_terms: { Args: { payload: Json }; Returns: Json };
            wealth_bank_major: {
                Args: { p_amount: number; p_currency: string };
                Returns: number;
            };
            wealth_capture_daily_snapshots: {
                Args: { p_limit?: number };
                Returns: Json;
            };
            wealth_command: {
                Args: { p_command: Json; p_user: string };
                Returns: Json;
            };
            wealth_save_liability: {
                Args: { p_data: Json; p_id?: string; p_user: string };
                Returns: string;
            };
            wealth_state: {
                Args: { p_limit?: number; p_page?: number; p_user: string };
                Returns: Json;
            };
            wealth_summary: { Args: { p_user: string }; Returns: Json };
        };
        Enums: {
            au_medicare_exemption_type: "none" | "full" | "half";
            au_tax_brackets: "0" | "15" | "30" | "37" | "45";
            crypto_price_source: "coinmarketcap" | "coingecko";
            employment_status:
                | "employed"
                | "waiting_start"
                | "resigned"
                | "terminated"
                | "long_leave"
                | "other";
            employment_type:
                | "full"
                | "casual"
                | "part"
                | "contractor"
                | "subcontractor"
                | "temp"
                | "intern"
                | "self_employed"
                | "other";
            liability_type:
                | "car"
                | "credit_card"
                | "telephone"
                | "loan"
                | "tax"
                | "bill"
                | "other";
            money_frequency:
                | "annum"
                | "month"
                | "fortnight"
                | "week"
                | "day"
                | "percent";
            salary_frequency: "m" | "x2m" | "2m" | "w" | "2w" | "4w";
        };
        CompositeTypes: Record<never, never>;
    };
    realtime: {
        Tables: {
            messages: {
                Row: {
                    binary_payload: string | null;
                    event: string | null;
                    extension: string;
                    id: string;
                    inserted_at: string;
                    payload: Json | null;
                    private: boolean | null;
                    skip_broadcast: boolean;
                    topic: string;
                    updated_at: string;
                };
                Insert: {
                    binary_payload?: string | null;
                    event?: string | null;
                    extension: string;
                    id?: string;
                    inserted_at?: string;
                    payload?: Json | null;
                    private?: boolean | null;
                    skip_broadcast?: boolean;
                    topic: string;
                    updated_at?: string;
                };
                Update: {
                    binary_payload?: string | null;
                    event?: string | null;
                    extension?: string;
                    id?: string;
                    inserted_at?: string;
                    payload?: Json | null;
                    private?: boolean | null;
                    skip_broadcast?: boolean;
                    topic?: string;
                    updated_at?: string;
                };
                Relationships: [];
            };
            schema_migrations: {
                Row: {
                    inserted_at: string | null;
                    version: number;
                };
                Insert: {
                    inserted_at?: string | null;
                    version: number;
                };
                Update: {
                    inserted_at?: string | null;
                    version?: number;
                };
                Relationships: [];
            };
            subscription: {
                Row: {
                    action_filter: string | null;
                    claims: Json;
                    claims_role: unknown;
                    created_at: string;
                    entity: unknown;
                    filters: Database["realtime"]["CompositeTypes"]["user_defined_filter"][];
                    id: number;
                    selected_columns: string[] | null;
                    subscription_id: string;
                };
                Insert: {
                    action_filter?: string | null;
                    claims: Json;
                    claims_role?: unknown;
                    created_at?: string;
                    entity: unknown;
                    filters?: Database["realtime"]["CompositeTypes"]["user_defined_filter"][];
                    id?: never;
                    selected_columns?: string[] | null;
                    subscription_id: string;
                };
                Update: {
                    action_filter?: string | null;
                    claims?: Json;
                    claims_role?: unknown;
                    created_at?: string;
                    entity?: unknown;
                    filters?: Database["realtime"]["CompositeTypes"]["user_defined_filter"][];
                    id?: never;
                    selected_columns?: string[] | null;
                    subscription_id?: string;
                };
                Relationships: [];
            };
        };
        Views: Record<never, never>;
        Functions: {
            apply_rls: {
                Args: { max_record_bytes?: number; wal: Json };
                Returns: Database["realtime"]["CompositeTypes"]["wal_rls"][];
                SetofOptions: {
                    from: "*";
                    to: "wal_rls";
                    isOneToOne: false;
                    isSetofReturn: true;
                };
            };
            authorize: {
                Args: {
                    claims: string;
                    headers: string;
                    read_extensions: string[];
                    role_name: string;
                    sub: string;
                    topic_name: string;
                    write_extensions: string[];
                };
                Returns: Record<string, unknown>;
            };
            broadcast_changes: {
                Args: {
                    event_name: string;
                    level?: string;
                    new: Record<string, unknown>;
                    old: Record<string, unknown>;
                    operation: string;
                    table_name: string;
                    table_schema: string;
                    topic_name: string;
                };
                Returns: undefined;
            };
            build_prepared_statement_sql: {
                Args: {
                    columns: Database["realtime"]["CompositeTypes"]["wal_column"][];
                    entity: unknown;
                    prepared_statement_name: string;
                };
                Returns: string;
            };
            cast: { Args: { type_: unknown; val: string }; Returns: Json };
            check_equality_op:
                | {
                      Args: {
                          op: Database["realtime"]["Enums"]["equality_op"];
                          type_: unknown;
                          val_1: string;
                          val_2: string;
                      };
                      Returns: boolean;
                  }
                | {
                      Args: {
                          negate: boolean;
                          op: Database["realtime"]["Enums"]["equality_op"];
                          type_: unknown;
                          val_1: string;
                          val_2: string;
                      };
                      Returns: boolean;
                  };
            is_visible_through_filters: {
                Args: {
                    columns: Database["realtime"]["CompositeTypes"]["wal_column"][];
                    filters: Database["realtime"]["CompositeTypes"]["user_defined_filter"][];
                };
                Returns: boolean;
            };
            list_changes: {
                Args: {
                    max_changes: number;
                    max_record_bytes: number;
                    publication: unknown;
                    slot_name: unknown;
                };
                Returns: {
                    errors: string[];
                    is_rls_enabled: boolean;
                    slot_changes_count: number;
                    subscription_ids: string[];
                    wal: Json;
                }[];
            };
            list_changes_sync: {
                Args: {
                    max_changes: number;
                    max_record_bytes: number;
                    publication: unknown;
                    slot_name: unknown;
                };
                Returns: {
                    errors: string[];
                    is_rls_enabled: boolean;
                    slot_changes_count: number;
                    subscription_ids: string[];
                    wal: Json;
                }[];
            };
            quote_wal2json: { Args: { entity: unknown }; Returns: string };
            send: {
                Args: {
                    event: string;
                    payload: Json;
                    private?: boolean;
                    topic: string;
                };
                Returns: undefined;
            };
            send_binary: {
                Args: {
                    event: string;
                    payload: string;
                    private?: boolean;
                    topic: string;
                };
                Returns: undefined;
            };
            settled_changes: {
                Args: {
                    max_changes: number;
                    opts: string[];
                    slot_name: unknown;
                };
                Returns: {
                    data: string;
                    lsn: unknown;
                    xid: unknown;
                }[];
            };
            to_regrole: { Args: { role_name: string }; Returns: unknown };
            topic: { Args: never; Returns: string };
            wal2json_escape_identifier: {
                Args: { name: string };
                Returns: string;
            };
        };
        Enums: {
            action: "INSERT" | "UPDATE" | "DELETE" | "TRUNCATE" | "ERROR";
            equality_op:
                | "eq"
                | "neq"
                | "lt"
                | "lte"
                | "gt"
                | "gte"
                | "in"
                | "like"
                | "ilike"
                | "is"
                | "match"
                | "imatch"
                | "isdistinct";
        };
        CompositeTypes: {
            user_defined_filter: {
                column_name: string | null;
                op: Database["realtime"]["Enums"]["equality_op"] | null;
                value: string | null;
                negate: boolean | null;
            };
            wal_column: {
                name: string | null;
                type_name: string | null;
                type_oid: unknown;
                value: Json | null;
                is_pkey: boolean | null;
                is_selectable: boolean | null;
            };
            wal_rls: {
                wal: Json | null;
                is_rls_enabled: boolean | null;
                subscription_ids: string[] | null;
                errors: string[] | null;
            };
        };
    };
    storage: {
        Tables: {
            buckets: {
                Row: {
                    allowed_mime_types: string[] | null;
                    avif_autodetection: boolean | null;
                    created_at: string | null;
                    file_size_limit: number | null;
                    id: string;
                    lifecycle_configuration: Json | null;
                    lifecycle_configuration_generation: string | null;
                    name: string;
                    owner: string | null;
                    owner_id: string | null;
                    public: boolean | null;
                    type: Database["storage"]["Enums"]["buckettype"];
                    updated_at: string | null;
                    versioning_status: string;
                };
                Insert: {
                    allowed_mime_types?: string[] | null;
                    avif_autodetection?: boolean | null;
                    created_at?: string | null;
                    file_size_limit?: number | null;
                    id: string;
                    lifecycle_configuration?: Json | null;
                    lifecycle_configuration_generation?: string | null;
                    name: string;
                    owner?: string | null;
                    owner_id?: string | null;
                    public?: boolean | null;
                    type?: Database["storage"]["Enums"]["buckettype"];
                    updated_at?: string | null;
                    versioning_status?: string;
                };
                Update: {
                    allowed_mime_types?: string[] | null;
                    avif_autodetection?: boolean | null;
                    created_at?: string | null;
                    file_size_limit?: number | null;
                    id?: string;
                    lifecycle_configuration?: Json | null;
                    lifecycle_configuration_generation?: string | null;
                    name?: string;
                    owner?: string | null;
                    owner_id?: string | null;
                    public?: boolean | null;
                    type?: Database["storage"]["Enums"]["buckettype"];
                    updated_at?: string | null;
                    versioning_status?: string;
                };
                Relationships: [];
            };
            buckets_analytics: {
                Row: {
                    created_at: string;
                    deleted_at: string | null;
                    format: string;
                    id: string;
                    name: string;
                    type: Database["storage"]["Enums"]["buckettype"];
                    updated_at: string;
                };
                Insert: {
                    created_at?: string;
                    deleted_at?: string | null;
                    format?: string;
                    id?: string;
                    name: string;
                    type?: Database["storage"]["Enums"]["buckettype"];
                    updated_at?: string;
                };
                Update: {
                    created_at?: string;
                    deleted_at?: string | null;
                    format?: string;
                    id?: string;
                    name?: string;
                    type?: Database["storage"]["Enums"]["buckettype"];
                    updated_at?: string;
                };
                Relationships: [];
            };
            buckets_vectors: {
                Row: {
                    created_at: string;
                    id: string;
                    type: Database["storage"]["Enums"]["buckettype"];
                    updated_at: string;
                };
                Insert: {
                    created_at?: string;
                    id: string;
                    type?: Database["storage"]["Enums"]["buckettype"];
                    updated_at?: string;
                };
                Update: {
                    created_at?: string;
                    id?: string;
                    type?: Database["storage"]["Enums"]["buckettype"];
                    updated_at?: string;
                };
                Relationships: [];
            };
            migrations: {
                Row: {
                    executed_at: string | null;
                    hash: string;
                    id: number;
                    name: string;
                };
                Insert: {
                    executed_at?: string | null;
                    hash: string;
                    id: number;
                    name: string;
                };
                Update: {
                    executed_at?: string | null;
                    hash?: string;
                    id?: number;
                    name?: string;
                };
                Relationships: [];
            };
            objects: {
                Row: {
                    archived_at: string | null;
                    bucket_id: string | null;
                    created_at: string | null;
                    id: string;
                    is_delete_marker: boolean;
                    is_versioned: boolean;
                    last_accessed_at: string | null;
                    metadata: Json | null;
                    name: string | null;
                    owner: string | null;
                    owner_id: string | null;
                    path_tokens: string[] | null;
                    updated_at: string | null;
                    user_metadata: Json | null;
                    version: string | null;
                };
                Insert: {
                    archived_at?: string | null;
                    bucket_id?: string | null;
                    created_at?: string | null;
                    id?: string;
                    is_delete_marker?: boolean;
                    is_versioned?: boolean;
                    last_accessed_at?: string | null;
                    metadata?: Json | null;
                    name?: string | null;
                    owner?: string | null;
                    owner_id?: string | null;
                    path_tokens?: string[] | null;
                    updated_at?: string | null;
                    user_metadata?: Json | null;
                    version?: string | null;
                };
                Update: {
                    archived_at?: string | null;
                    bucket_id?: string | null;
                    created_at?: string | null;
                    id?: string;
                    is_delete_marker?: boolean;
                    is_versioned?: boolean;
                    last_accessed_at?: string | null;
                    metadata?: Json | null;
                    name?: string | null;
                    owner?: string | null;
                    owner_id?: string | null;
                    path_tokens?: string[] | null;
                    updated_at?: string | null;
                    user_metadata?: Json | null;
                    version?: string | null;
                };
                Relationships: [
                    {
                        foreignKeyName: "objects_bucketId_fkey";
                        columns: ["bucket_id"];
                        isOneToOne: false;
                        referencedRelation: "buckets";
                        referencedColumns: ["id"];
                    },
                ];
            };
            s3_multipart_uploads: {
                Row: {
                    bucket_id: string;
                    created_at: string;
                    id: string;
                    in_progress_size: number;
                    key: string;
                    metadata: Json | null;
                    owner_id: string | null;
                    upload_signature: string;
                    user_metadata: Json | null;
                    version: string;
                };
                Insert: {
                    bucket_id: string;
                    created_at?: string;
                    id: string;
                    in_progress_size?: number;
                    key: string;
                    metadata?: Json | null;
                    owner_id?: string | null;
                    upload_signature: string;
                    user_metadata?: Json | null;
                    version: string;
                };
                Update: {
                    bucket_id?: string;
                    created_at?: string;
                    id?: string;
                    in_progress_size?: number;
                    key?: string;
                    metadata?: Json | null;
                    owner_id?: string | null;
                    upload_signature?: string;
                    user_metadata?: Json | null;
                    version?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "s3_multipart_uploads_bucket_id_fkey";
                        columns: ["bucket_id"];
                        isOneToOne: false;
                        referencedRelation: "buckets";
                        referencedColumns: ["id"];
                    },
                ];
            };
            s3_multipart_uploads_parts: {
                Row: {
                    bucket_id: string;
                    created_at: string;
                    etag: string;
                    id: string;
                    key: string;
                    owner_id: string | null;
                    part_number: number;
                    size: number;
                    upload_id: string;
                    version: string;
                };
                Insert: {
                    bucket_id: string;
                    created_at?: string;
                    etag: string;
                    id?: string;
                    key: string;
                    owner_id?: string | null;
                    part_number: number;
                    size?: number;
                    upload_id: string;
                    version: string;
                };
                Update: {
                    bucket_id?: string;
                    created_at?: string;
                    etag?: string;
                    id?: string;
                    key?: string;
                    owner_id?: string | null;
                    part_number?: number;
                    size?: number;
                    upload_id?: string;
                    version?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "s3_multipart_uploads_parts_bucket_id_fkey";
                        columns: ["bucket_id"];
                        isOneToOne: false;
                        referencedRelation: "buckets";
                        referencedColumns: ["id"];
                    },
                    {
                        foreignKeyName: "s3_multipart_uploads_parts_upload_id_fkey";
                        columns: ["upload_id"];
                        isOneToOne: false;
                        referencedRelation: "s3_multipart_uploads";
                        referencedColumns: ["id"];
                    },
                ];
            };
            vector_indexes: {
                Row: {
                    bucket_id: string;
                    created_at: string;
                    data_type: string;
                    dimension: number;
                    distance_metric: string;
                    id: string;
                    metadata_configuration: Json | null;
                    name: string;
                    updated_at: string;
                };
                Insert: {
                    bucket_id: string;
                    created_at?: string;
                    data_type: string;
                    dimension: number;
                    distance_metric: string;
                    id?: string;
                    metadata_configuration?: Json | null;
                    name: string;
                    updated_at?: string;
                };
                Update: {
                    bucket_id?: string;
                    created_at?: string;
                    data_type?: string;
                    dimension?: number;
                    distance_metric?: string;
                    id?: string;
                    metadata_configuration?: Json | null;
                    name?: string;
                    updated_at?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "vector_indexes_bucket_id_fkey";
                        columns: ["bucket_id"];
                        isOneToOne: false;
                        referencedRelation: "buckets_vectors";
                        referencedColumns: ["id"];
                    },
                ];
            };
        };
        Views: Record<never, never>;
        Functions: {
            allow_any_operation: {
                Args: { expected_operations: string[] };
                Returns: boolean;
            };
            allow_only_operation: {
                Args: { expected_operation: string };
                Returns: boolean;
            };
            can_insert_object: {
                Args: {
                    bucketid: string;
                    metadata: Json;
                    name: string;
                    owner: string;
                };
                Returns: undefined;
            };
            extension: { Args: { name: string }; Returns: string };
            filename: { Args: { name: string }; Returns: string };
            foldername: { Args: { name: string }; Returns: string[] };
            get_common_prefix: {
                Args: { p_delimiter: string; p_key: string; p_prefix: string };
                Returns: string;
            };
            get_size_by_bucket: {
                Args: { delete_markers?: string; noncurrent_versions?: string };
                Returns: {
                    bucket_id: string;
                    size: number;
                }[];
            };
            list_multipart_uploads_with_delimiter: {
                Args: {
                    bucket_id: string;
                    delimiter_param: string;
                    max_keys?: number;
                    next_key_token?: string;
                    next_upload_token?: string;
                    prefix_param: string;
                    raw_prefix_param?: string;
                };
                Returns: {
                    created_at: string;
                    id: string;
                    key: string;
                }[];
            };
            list_objects_with_delimiter: {
                Args: {
                    _bucket_id: string;
                    delete_markers?: string;
                    delimiter_param: string;
                    max_keys?: number;
                    next_token?: string;
                    next_token_archived_at?: string;
                    next_token_version?: string;
                    noncurrent_versions?: string;
                    prefix_param: string;
                    sort_order?: string;
                    start_after?: string;
                };
                Returns: {
                    archived_at: string;
                    created_at: string;
                    id: string;
                    is_delete_marker: boolean;
                    is_versioned: boolean;
                    last_accessed_at: string;
                    metadata: Json;
                    name: string;
                    updated_at: string;
                    version: string;
                }[];
            };
            operation: { Args: never; Returns: string };
            search: {
                Args: {
                    bucketname: string;
                    delete_markers?: string;
                    levels?: number;
                    limits?: number;
                    noncurrent_versions?: string;
                    offsets?: number;
                    prefix: string;
                    search?: string;
                    sortcolumn?: string;
                    sortorder?: string;
                };
                Returns: {
                    archived_at: string;
                    created_at: string;
                    id: string;
                    is_delete_marker: boolean;
                    is_versioned: boolean;
                    last_accessed_at: string;
                    metadata: Json;
                    name: string;
                    updated_at: string;
                    version: string;
                }[];
            };
            search_by_timestamp: {
                Args: {
                    delete_markers?: string;
                    noncurrent_versions?: string;
                    p_bucket_id: string;
                    p_level: number;
                    p_limit: number;
                    p_prefix: string;
                    p_sort_column: string;
                    p_sort_column_after: string;
                    p_sort_order: string;
                    p_start_after: string;
                    p_start_after_version?: string;
                };
                Returns: {
                    archived_at: string;
                    created_at: string;
                    id: string;
                    is_delete_marker: boolean;
                    is_versioned: boolean;
                    key: string;
                    last_accessed_at: string;
                    metadata: Json;
                    name: string;
                    updated_at: string;
                    version: string;
                }[];
            };
            search_v2: {
                Args: {
                    bucket_name: string;
                    delete_markers?: string;
                    levels?: number;
                    limits?: number;
                    noncurrent_versions?: string;
                    prefix: string;
                    sort_column?: string;
                    sort_column_after?: string;
                    sort_order?: string;
                    start_after?: string;
                    start_after_archived_at?: string;
                    start_after_is_continuation?: boolean;
                    start_after_version?: string;
                };
                Returns: {
                    archived_at: string;
                    created_at: string;
                    id: string;
                    is_delete_marker: boolean;
                    is_versioned: boolean;
                    key: string;
                    last_accessed_at: string;
                    metadata: Json;
                    name: string;
                    updated_at: string;
                    version: string;
                }[];
            };
        };
        Enums: {
            buckettype: "STANDARD" | "ANALYTICS" | "VECTOR";
        };
        CompositeTypes: Record<never, never>;
    };
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<
    keyof Database,
    "public"
>];

export type Tables<
    DefaultSchemaTableNameOrOptions extends
        | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
        | { schema: keyof DatabaseWithoutInternals },
    TableName extends DefaultSchemaTableNameOrOptions extends {
        schema: keyof DatabaseWithoutInternals;
    }
        ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
              DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
        : never = never,
> = DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
}
    ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
          DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
          Row: infer R;
      }
        ? R
        : never
    : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
            DefaultSchema["Views"])
      ? (DefaultSchema["Tables"] &
            DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
            Row: infer R;
        }
          ? R
          : never
      : never;

export type TablesInsert<
    DefaultSchemaTableNameOrOptions extends
        | keyof DefaultSchema["Tables"]
        | { schema: keyof DatabaseWithoutInternals },
    TableName extends DefaultSchemaTableNameOrOptions extends {
        schema: keyof DatabaseWithoutInternals;
    }
        ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
        : never = never,
> = DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
}
    ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
          Insert: infer I;
      }
        ? I
        : never
    : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
      ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
            Insert: infer I;
        }
          ? I
          : never
      : never;

export type TablesUpdate<
    DefaultSchemaTableNameOrOptions extends
        | keyof DefaultSchema["Tables"]
        | { schema: keyof DatabaseWithoutInternals },
    TableName extends DefaultSchemaTableNameOrOptions extends {
        schema: keyof DatabaseWithoutInternals;
    }
        ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
        : never = never,
> = DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
}
    ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
          Update: infer U;
      }
        ? U
        : never
    : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
      ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
            Update: infer U;
        }
          ? U
          : never
      : never;

export type Enums<
    DefaultSchemaEnumNameOrOptions extends
        | keyof DefaultSchema["Enums"]
        | { schema: keyof DatabaseWithoutInternals },
    EnumName extends DefaultSchemaEnumNameOrOptions extends {
        schema: keyof DatabaseWithoutInternals;
    }
        ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
        : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
}
    ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
    : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
      ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
      : never;

export type CompositeTypes<
    PublicCompositeTypeNameOrOptions extends
        | keyof DefaultSchema["CompositeTypes"]
        | { schema: keyof DatabaseWithoutInternals },
    CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
        schema: keyof DatabaseWithoutInternals;
    }
        ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
        : never = never,
> = PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
}
    ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
    : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
      ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
      : never;

export const Constants = {
    public: {
        Enums: {
            au_medicare_exemption_type: ["none", "full", "half"],
            au_tax_brackets: ["0", "15", "30", "37", "45"],
            crypto_price_source: ["coinmarketcap", "coingecko"],
            employment_status: [
                "employed",
                "waiting_start",
                "resigned",
                "terminated",
                "long_leave",
                "other",
            ],
            employment_type: [
                "full",
                "casual",
                "part",
                "contractor",
                "subcontractor",
                "temp",
                "intern",
                "self_employed",
                "other",
            ],
            liability_type: [
                "car",
                "credit_card",
                "telephone",
                "loan",
                "tax",
                "bill",
                "other",
            ],
            money_frequency: [
                "annum",
                "month",
                "fortnight",
                "week",
                "day",
                "percent",
            ],
            salary_frequency: ["m", "x2m", "2m", "w", "2w", "4w"],
        },
    },
    realtime: {
        Enums: {
            action: ["INSERT", "UPDATE", "DELETE", "TRUNCATE", "ERROR"],
            equality_op: [
                "eq",
                "neq",
                "lt",
                "lte",
                "gt",
                "gte",
                "in",
                "like",
                "ilike",
                "is",
                "match",
                "imatch",
                "isdistinct",
            ],
        },
    },
    storage: {
        Enums: {
            buckettype: ["STANDARD", "ANALYTICS", "VECTOR"],
        },
    },
} as const;
