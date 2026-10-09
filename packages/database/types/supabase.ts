export type Json =
    | string
    | number
    | boolean
    | null
    | { [key: string]: Json | undefined }
    | Json[];

export type Database = {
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
            employer: {
                Row: {
                    au_abn: string | null;
                    created_at: string;
                    deleted_at: string | null;
                    domain: string | null;
                    id: string;
                    legal_name: string | null;
                    modified_at: string | null;
                };
                Insert: {
                    au_abn?: string | null;
                    created_at?: string;
                    deleted_at?: string | null;
                    domain?: string | null;
                    id?: string;
                    legal_name?: string | null;
                    modified_at?: string | null;
                };
                Update: {
                    au_abn?: string | null;
                    created_at?: string;
                    deleted_at?: string | null;
                    domain?: string | null;
                    id?: string;
                    legal_name?: string | null;
                    modified_at?: string | null;
                };
                Relationships: [];
            };
            employment: {
                Row: {
                    annual_bonus_amount: number | null;
                    annual_bonus_pay_frequency:
                        | Database["public"]["Enums"]["money_frequency"]
                        | null;
                    annual_bonus_percent: number | null;
                    annual_salary: number | null;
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
                    pay_currency: string;
                    pay_day_of_month: number | null;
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
                    pay_currency?: string;
                    pay_day_of_month?: number | null;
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
                    pay_currency?: string;
                    pay_day_of_month?: number | null;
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
                        columns: ["linked_pay_account"];
                        isOneToOne: false;
                        referencedRelation: "redbark_account";
                        referencedColumns: ["id"];
                    },
                    {
                        foreignKeyName: "employment_linked_pay_account_fkey";
                        columns: ["linked_pay_account"];
                        isOneToOne: false;
                        referencedRelation: "redbark_accounts";
                        referencedColumns: ["id"];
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
            liability: {
                Row: {
                    accelarated_payment_rate: number;
                    created_at: string;
                    deleted_at: string | null;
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
                    start_balance: number;
                    start_date: string | null;
                    type: Database["public"]["Enums"]["liability_type"];
                    user: string;
                };
                Insert: {
                    accelarated_payment_rate?: number;
                    created_at?: string;
                    deleted_at?: string | null;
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
                    start_balance: number;
                    start_date?: string | null;
                    type: Database["public"]["Enums"]["liability_type"];
                    user: string;
                };
                Update: {
                    accelarated_payment_rate?: number;
                    created_at?: string;
                    deleted_at?: string | null;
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
                    start_balance?: number;
                    start_date?: string | null;
                    type?: Database["public"]["Enums"]["liability_type"];
                    user?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "liability_linked_account_fkey";
                        columns: ["linked_account"];
                        isOneToOne: false;
                        referencedRelation: "redbark_account";
                        referencedColumns: ["id"];
                    },
                    {
                        foreignKeyName: "liability_linked_account_fkey";
                        columns: ["linked_account"];
                        isOneToOne: false;
                        referencedRelation: "redbark_accounts";
                        referencedColumns: ["id"];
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
                    sha256: string;
                };
                Insert: {
                    content: string;
                    content_type: string;
                    domain: string;
                    expires_at: string;
                    fetched_at?: string;
                    merchant_id: string;
                    sha256: string;
                };
                Update: {
                    content?: string;
                    content_type?: string;
                    domain?: string;
                    expires_at?: string;
                    fetched_at?: string;
                    merchant_id?: string;
                    sha256?: string;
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
            property: {
                Row: {
                    address_city: string | null;
                    address_line_1: string | null;
                    address_line_2: string | null;
                    address_postcode: string | null;
                    address_state: string | null;
                    au_realestate_property_id: string | null;
                    created_at: string;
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
                };
                Insert: {
                    address_city?: string | null;
                    address_line_1?: string | null;
                    address_line_2?: string | null;
                    address_postcode?: string | null;
                    address_state?: string | null;
                    au_realestate_property_id?: string | null;
                    created_at?: string;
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
                };
                Update: {
                    address_city?: string | null;
                    address_line_1?: string | null;
                    address_line_2?: string | null;
                    address_postcode?: string | null;
                    address_state?: string | null;
                    au_realestate_property_id?: string | null;
                    created_at?: string;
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
                };
                Relationships: [
                    {
                        foreignKeyName: "property_loan1_linked_liability_fkey";
                        columns: ["loan1_linked_liability"];
                        isOneToOne: false;
                        referencedRelation: "liability";
                        referencedColumns: ["id"];
                    },
                    {
                        foreignKeyName: "property_loan2_linked_liability_fkey";
                        columns: ["loan2_linked_liability"];
                        isOneToOne: false;
                        referencedRelation: "liability";
                        referencedColumns: ["id"];
                    },
                    {
                        foreignKeyName: "property_loan3_linked_liability_fkey";
                        columns: ["loan3_linked_liability"];
                        isOneToOne: false;
                        referencedRelation: "liability";
                        referencedColumns: ["id"];
                    },
                    {
                        foreignKeyName: "property_loan4_linked_liability_fkey";
                        columns: ["loan4_linked_liability"];
                        isOneToOne: false;
                        referencedRelation: "liability";
                        referencedColumns: ["id"];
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
            redbark_account: {
                Row: {
                    account_number: string | null;
                    category: string | null;
                    changed_at: string | null;
                    connection: string | null;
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
                    observed_at: string | null;
                    payload: Json | null;
                    provider: string | null;
                    status: string | null;
                    type: string | null;
                    user: string;
                    user_redbark_id: string;
                };
                Insert: {
                    account_number?: string | null;
                    category?: string | null;
                    changed_at?: string | null;
                    connection?: string | null;
                    created_at?: string;
                    currency?: string | null;
                    deleted_at?: string | null;
                    id: string;
                    institution_id?: string | null;
                    institution_logo?: string | null;
                    institution_name?: string | null;
                    is_livemode?: boolean | null;
                    last_updated_at?: string | null;
                    name?: string | null;
                    observed_at?: string | null;
                    payload?: Json | null;
                    provider?: string | null;
                    status?: string | null;
                    type?: string | null;
                    user: string;
                    user_redbark_id: string;
                };
                Update: {
                    account_number?: string | null;
                    category?: string | null;
                    changed_at?: string | null;
                    connection?: string | null;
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
                    observed_at?: string | null;
                    payload?: Json | null;
                    provider?: string | null;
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
                    source_parent_id: string | null;
                    user_redbark_id: string;
                };
                Insert: {
                    archived?: boolean | null;
                    changed_at: string;
                    color?: string | null;
                    deleted_at?: string | null;
                    icon?: string | null;
                    id: string;
                    name?: string | null;
                    observed_at: string;
                    parent_id?: string | null;
                    payload: Json;
                    position?: number | null;
                    source_parent_id?: string | null;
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
                    source_parent_id?: string | null;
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
                    instrument_id: string | null;
                    name: string | null;
                    observed_at: string;
                    payload: Json;
                    quantity: number | null;
                    symbol: string | null;
                    user_redbark_id: string;
                };
                Insert: {
                    account_id: string;
                    changed_at: string;
                    currency?: string | null;
                    deleted_at?: string | null;
                    id: string;
                    instrument_id?: string | null;
                    name?: string | null;
                    observed_at: string;
                    payload: Json;
                    quantity?: number | null;
                    symbol?: string | null;
                    user_redbark_id: string;
                };
                Update: {
                    account_id?: string;
                    changed_at?: string;
                    currency?: string | null;
                    deleted_at?: string | null;
                    id?: string;
                    instrument_id?: string | null;
                    name?: string | null;
                    observed_at?: string;
                    payload?: Json;
                    quantity?: number | null;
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
                    type: string | null;
                    user_redbark_id: string;
                };
                Insert: {
                    available?: boolean | null;
                    changed_at: string;
                    country?: string | null;
                    deleted_at?: string | null;
                    directory_observed_at?: string | null;
                    id: string;
                    logo?: string | null;
                    name?: string | null;
                    observed_at: string;
                    payload: Json;
                    provider: string;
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
                    id: string;
                    observed_at: string;
                    payload: Json;
                    quantity?: number | null;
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
                    extended_description: string | null;
                    id: string;
                    merchant_category_code: string | null;
                    merchant_id: string | null;
                    merchant_name: string | null;
                    observed_at: string;
                    payload: Json;
                    reference: string | null;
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
                    extended_description?: string | null;
                    id: string;
                    merchant_category_code?: string | null;
                    merchant_id?: string | null;
                    merchant_name?: string | null;
                    observed_at: string;
                    payload: Json;
                    reference?: string | null;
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
                    extended_description?: string | null;
                    id?: string;
                    merchant_category_code?: string | null;
                    merchant_id?: string | null;
                    merchant_name?: string | null;
                    observed_at?: string;
                    payload?: Json;
                    reference?: string | null;
                    source_category_id?: string | null;
                    status?: string | null;
                    user_redbark_id?: string;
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
                };
                Relationships: [];
            };
            user_preferences: {
                Row: {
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
                    modified_at: string;
                    start_of_week: number;
                    user: string;
                };
                Insert: {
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
                    modified_at?: string;
                    start_of_week?: number;
                    user: string;
                };
                Update: {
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
                    modified_at?: string;
                    start_of_week?: number;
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
                    account_id: string;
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
                    status: string | null;
                    timezone: string | null;
                    user: string;
                };
                Insert: {
                    account_id: string;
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
                    status?: string | null;
                    timezone?: string | null;
                    user: string;
                };
                Update: {
                    account_id?: string;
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
            vehicle: {
                Row: {
                    added_value_accessories: number | null;
                    average_annual_kms: number | null;
                    build_year: number | null;
                    colour: string | null;
                    condition: number | null;
                    created_at: string;
                    current_value: number;
                    deleted_at: string | null;
                    garaging_state: string | null;
                    id: string;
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
                    vin: string | null;
                };
                Insert: {
                    added_value_accessories?: number | null;
                    average_annual_kms?: number | null;
                    build_year?: number | null;
                    colour?: string | null;
                    condition?: number | null;
                    created_at?: string;
                    current_value: number;
                    deleted_at?: string | null;
                    garaging_state?: string | null;
                    id?: string;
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
                    vin?: string | null;
                };
                Update: {
                    added_value_accessories?: number | null;
                    average_annual_kms?: number | null;
                    build_year?: number | null;
                    colour?: string | null;
                    condition?: number | null;
                    created_at?: string;
                    current_value?: number;
                    deleted_at?: string | null;
                    garaging_state?: string | null;
                    id?: string;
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
                    vin?: string | null;
                };
                Relationships: [
                    {
                        foreignKeyName: "vehicle_loan_linked_liability_fkey";
                        columns: ["loan_linked_liability"];
                        isOneToOne: false;
                        referencedRelation: "liability";
                        referencedColumns: ["id"];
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
        };
        Views: {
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
        };
        Functions: {
            bytea_to_numeric: { Args: { b: string }; Returns: number };
            generate_ulid: { Args: { prefix?: string }; Returns: string };
            merchant_enrichment: {
                Args: { p_action: string; p_data?: Json; p_owner: string };
                Returns: Json;
            };
            merchant_next_retry_at: {
                Args: { base_time: string };
                Returns: string;
            };
            merchant_safe_label: { Args: { value: string }; Returns: string };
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
            to_base32: { Args: { n: number; width: number }; Returns: string };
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
        CompositeTypes: {
            [_ in never]: never;
        };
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
        Views: {
            [_ in never]: never;
        };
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
        Views: {
            [_ in never]: never;
        };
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
        CompositeTypes: {
            [_ in never]: never;
        };
    };
};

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
