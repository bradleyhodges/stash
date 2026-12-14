import { sql } from "drizzle-orm";
import {
    bigint,
    boolean,
    check,
    customType,
    date,
    foreignKey,
    index,
    integer,
    jsonb,
    numeric,
    pgPolicy,
    pgSchema,
    primaryKey,
    real,
    smallint,
    text,
    timestamp,
    unique,
    uniqueIndex,
    uuid,
} from "drizzle-orm/pg-core";

export const stash = pgSchema("stash");

/** Owner-only evidence that restored rows committed with a particular filesystem journal. */
export const recovery_commitInStash = stash.table.withRLS(
    "recovery_commit",
    {
        singleton: boolean().primaryKey().default(true),
        operation: uuid().notNull().unique(),
        auth_epoch: uuid().notNull().default(sql`pg_catalog.gen_random_uuid()`),
        committed_at: timestamp({ mode: "string", withTimezone: true })
            .notNull()
            .default(sql`clock_timestamp()`),
    },
    (table) => [
        check("recovery_commit_singleton_check", sql`${table.singleton}`),
    ],
);

export const market_fxInStash = stash.table.withRLS(
    "market_fx",
    {
        currency: text().notNull(),
        date: date().notNull(),
        rate: numeric().notNull(),
        observed_at: timestamp({
            mode: "string",
            withTimezone: true,
        }).notNull(),
        fetched_at: timestamp({ mode: "string", withTimezone: true })
            .notNull()
            .default(sql`now()`),
    },
    (table) => [
        primaryKey({ columns: [table.currency, table.date] }),
        check(
            "market_fx_currency_check",
            sql`${table.currency} IN ('AUD','NZD','CAD','GBP','EUR','DKK','NOK','PLN','SEK','BRL')`,
        ),
        check(
            "market_fx_rate_check",
            sql`${table.rate}>0 AND ${table.rate}<'Infinity'::numeric AND length(${table.rate}::text)<=100`,
        ),
        pgPolicy("stash_server_access", {
            to: "stash_app",
            using: sql`true`,
            withCheck: sql`true`,
        }),
    ],
);
export const market_quoteInStash = stash.table.withRLS(
    "market_quote",
    {
        kind: text().notNull(),
        symbol: text().notNull(),
        price: numeric().notNull(),
        observed_at: timestamp({
            mode: "string",
            withTimezone: true,
        }).notNull(),
        fetched_at: timestamp({ mode: "string", withTimezone: true })
            .notNull()
            .default(sql`now()`),
    },
    (table) => [
        primaryKey({ columns: [table.kind, table.symbol] }),
        check(
            "market_quote_price_check",
            sql`${table.price}>0 AND ${table.price}<'Infinity'::numeric AND length(${table.price}::text)<=100`,
        ),
        check(
            "market_quote_check",
            sql`(${table.kind}='crypto' AND ${table.symbol} IN ('BTC','ETH')) OR (${table.kind}='metal' AND ${table.symbol} IN ('XAU','XAG','XPT','XPD'))`,
        ),
        pgPolicy("stash_server_access", {
            to: "stash_app",
            using: sql`true`,
            withCheck: sql`true`,
        }),
    ],
);

export const job_scheduleInStash = stash.table.withRLS(
    "job_schedule",
    {
        id: text().primaryKey(),
        enabled: boolean().notNull().default(true),
        schedule: text().notNull(),
        timezone: text().notNull(),
        version: integer().notNull().default(1),
        next_run_at: timestamp({
            mode: "string",
            withTimezone: true,
        }).notNull(),
        updated_at: timestamp({ mode: "string", withTimezone: true })
            .notNull()
            .default(sql`clock_timestamp()`),
        updated_by: text().references(() => userInStash.id, {
            onDelete: "set null",
        }),
    },
    (table) => [
        index("job_schedule_due_idx")
            .on(table.next_run_at)
            .where(sql`${table.enabled}`),
        check(
            "job_schedule_id_check",
            sql`${table.id} ~ '^[a-z][a-z0-9-]{0,63}$'`,
        ),
        check(
            "job_schedule_schedule_check",
            sql`length(${table.schedule}) BETWEEN 9 AND 100`,
        ),
        check(
            "job_schedule_timezone_check",
            sql`length(${table.timezone}) BETWEEN 1 AND 64`,
        ),
        check("job_schedule_version_check", sql`${table.version}>0`),
    ],
);
export const job_runInStash = stash.table.withRLS(
    "job_run",
    {
        id: text().primaryKey().default(sql`stash.generate_ulid()`),
        job_id: text()
            .notNull()
            .references(() => job_scheduleInStash.id),
        concurrency_group: text().notNull(),
        trigger: text().notNull(),
        scheduled_for: timestamp({ mode: "string", withTimezone: true }),
        requested_at: timestamp({ mode: "string", withTimezone: true })
            .notNull()
            .default(sql`clock_timestamp()`),
        requested_by: text().references(() => userInStash.id, {
            onDelete: "set null",
        }),
        started_at: timestamp({ mode: "string", withTimezone: true }),
        finished_at: timestamp({ mode: "string", withTimezone: true }),
        status: text().notNull().default("queued"),
        counts: jsonb().notNull().default({}),
        error_code: text(),
        cancel_requested_at: timestamp({ mode: "string", withTimezone: true }),
        lease_token: uuid(),
        lease_expires_at: timestamp({ mode: "string", withTimezone: true }),
    },
    (table) => [
        uniqueIndex("job_run_occurrence_idx")
            .on(table.job_id, table.scheduled_for)
            .where(sql`${table.trigger}='scheduled'`),
        uniqueIndex("job_run_pending_idx")
            .on(table.job_id, table.trigger)
            .where(sql`${table.status}='queued'`),
        index("job_run_queue_idx")
            .on(table.requested_at, table.id)
            .where(sql`${table.status}='queued'`),
        index("job_run_history_idx").on(table.id.desc()),
        index("job_run_finished_idx")
            .on(table.finished_at)
            .where(sql`${table.finished_at} IS NOT NULL`),
        check(
            "job_run_trigger_check",
            sql`${table.trigger} IN ('scheduled','manual','rule_change')`,
        ),
        check(
            "job_run_status_check",
            sql`${table.status} IN ('queued','running','completed','deferred','skipped','busy','partial','failed','cancelled','timed_out','interrupted')`,
        ),
        check(
            "job_run_counts_check",
            sql`jsonb_typeof(${table.counts})='object' AND octet_length(${table.counts}::text)<=2048`,
        ),
        check(
            "job_run_error_code_check",
            sql`${table.error_code} IN ('provider_unavailable','work_failed','lease_lost','runtime_stopped','deadline_exceeded','remote_archive_too_large','remote_encryption_required','pro_tls_failed')`,
        ),
        check(
            "job_run_check",
            sql`(${table.trigger}='scheduled')=(${table.scheduled_for} IS NOT NULL)`,
        ),
        check(
            "job_run_check1",
            sql`(${table.status} IN ('queued','running'))=(${table.finished_at} IS NULL)`,
        ),
    ],
);
export const job_leaseInStash = stash.table.withRLS(
    "job_lease",
    {
        concurrency_group: text().primaryKey(),
        run_id: text()
            .notNull()
            .unique()
            .references(() => job_runInStash.id, { onDelete: "cascade" }),
        owner: uuid().notNull(),
        token: uuid().notNull(),
        expires_at: timestamp({ mode: "string", withTimezone: true }).notNull(),
    },
    (table) => [index("job_lease_expiry_idx").on(table.expires_at)],
);
export const job_requestInStash = stash.table.withRLS(
    "job_request",
    {
        actor: text()
            .notNull()
            .references(() => userInStash.id, { onDelete: "cascade" }),
        request_id: uuid().notNull(),
        action: text().notNull(),
        target: text().notNull(),
        run_id: text()
            .notNull()
            .references(() => job_runInStash.id, { onDelete: "cascade" }),
    },
    (table) => [
        primaryKey({ columns: [table.actor, table.request_id] }),
        check(
            "job_request_action_check",
            sql`${table.action} IN ('run','cancel')`,
        ),
    ],
);

export const au_medicare_exemption_typeInStash = stash.enum(
    "au_medicare_exemption_type",
    ["none", "full", "half"],
);
export const au_tax_bracketsInStash = stash.enum("au_tax_brackets", [
    "0",
    "15",
    "30",
    "37",
    "45",
]);
export const crypto_price_sourceInStash = stash.enum("crypto_price_source", [
    "coinmarketcap",
    "coingecko",
]);
export const employment_statusInStash = stash.enum("employment_status", [
    "employed",
    "waiting_start",
    "resigned",
    "terminated",
    "long_leave",
    "other",
]);
export const employment_typeInStash = stash.enum("employment_type", [
    "full",
    "casual",
    "part",
    "contractor",
    "subcontractor",
    "temp",
    "intern",
    "other",
    "self_employed",
]);
export const liability_typeInStash = stash.enum("liability_type", [
    "car",
    "credit_card",
    "telephone",
    "loan",
    "tax",
    "bill",
    "other",
]);
export const money_frequencyInStash = stash.enum("money_frequency", [
    "annum",
    "month",
    "fortnight",
    "week",
    "day",
    "percent",
]);
export const salary_frequencyInStash = stash.enum("salary_frequency", [
    "m",
    "x2m",
    "2m",
    "w",
    "2w",
    "4w",
]);

export const accountInStash = stash.table.withRLS(
    "account",
    {
        userId: text()
            .notNull()
            .references(() => userInStash.id, {
                onDelete: "cascade",
                onUpdate: "cascade",
            }),
        type: text().notNull(),
        provider: text().notNull(),
        providerAccountId: text().notNull(),
        refresh_token: text(),
        access_token: text(),
        expires_at: integer(),
        token_type: text(),
        scope: text(),
        id_token: text(),
        session_state: text(),
        createdAt: timestamp({ mode: "string", precision: 3 })
            .default(sql`CURRENT_TIMESTAMP`)
            .notNull(),
        updatedAt: timestamp({ mode: "string", precision: 3 })
            .default(sql`CURRENT_TIMESTAMP`)
            .notNull(),
    },
    (table) => [
        primaryKey({
            columns: [table.provider, table.providerAccountId],
            name: "Account_pkey",
        }),
        index("Account_userId_idx").using(
            "btree",
            table.userId.asc().nullsLast(),
        ),
    ],
);

export const application_auditInStash = stash.table.withRLS(
    "application_audit",
    {
        id: text().default(sql`stash.generate_ulid(NULL::text)`).primaryKey(),
        actor: text().references(() => userInStash.id, {
            onDelete: "set null",
        }),
        action: text().notNull(),
        target: text(),
        created_at: timestamp({ mode: "string", withTimezone: true })
            .default(sql`now()`)
            .notNull(),
    },
    (table) => [
        index("application_audit_actor_idx").using(
            "btree",
            table.actor.asc().nullsLast(),
        ),
        index("application_audit_created_idx").using(
            "btree",
            table.created_at.desc().nullsFirst(),
        ),
        check(
            "application_audit_id_ulid",
            sql`(id ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'::text)`,
        ),
    ],
);

export const asset_valuationInStash = stash.table.withRLS(
    "asset_valuation",
    {
        id: text().default(sql`stash.generate_ulid(NULL::text)`).primaryKey(),
        user: text()
            .notNull()
            .references(() => userInStash.id, { onDelete: "cascade" }),
        asset_id: text().notNull(),
        kind: text().notNull(),
        value: customType<{ data: string }>({
            dataType: () => "stash.wealth_money",
        })().notNull(),
        date: date().notNull(),
        created_at: timestamp({ mode: "string", withTimezone: true })
            .default(sql`now()`)
            .notNull(),
        metal_price_id: uuid().references(() => precious_metal_priceInStash.id),
        quantity_grams: numeric({ precision: 18, scale: 6 }),
    },
    (table) => [
        index("asset_valuation_chronology").using(
            "btree",
            table.user.asc().nullsLast(),
            table.kind.asc().nullsLast(),
            table.asset_id.asc().nullsLast(),
            table.date.desc().nullsFirst(),
        ),
        uniqueIndex("asset_valuation_metal_day")
            .using(
                "btree",
                table.asset_id.asc().nullsLast(),
                table.date.asc().nullsLast(),
            )
            .where(sql`(metal_price_id IS NOT NULL)`),
        index("asset_valuation_metal_quote")
            .using("btree", table.metal_price_id.asc().nullsLast())
            .where(sql`(metal_price_id IS NOT NULL)`),
        index("asset_valuation_owner").using(
            "btree",
            table.user.asc().nullsLast(),
            table.id.asc().nullsLast(),
        ),
        check(
            "asset_valuation_id_ulid",
            sql`(id ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'::text)`,
        ),
        check(
            "asset_valuation_kind_check",
            sql`(kind = ANY (ARRAY['property'::text, 'vehicle'::text, 'other'::text]))`,
        ),
        check(
            "asset_valuation_metal_provenance",
            sql`(((metal_price_id IS NULL) AND (quantity_grams IS NULL)) OR ((metal_price_id IS NOT NULL) AND (quantity_grams IS NOT NULL) AND (quantity_grams > (0)::numeric) AND (quantity_grams <= (1000000)::numeric) AND (kind = 'other'::text)))`,
        ),
    ],
);

export const authenticatorInStash = stash.table.withRLS(
    "authenticator",
    {
        credentialID: text().notNull(),
        userId: text()
            .notNull()
            .references(() => userInStash.id, {
                onDelete: "cascade",
                onUpdate: "cascade",
            }),
        providerAccountId: text().notNull(),
        credentialPublicKey: text().notNull(),
        counter: integer().notNull(),
        credentialDeviceType: text().notNull(),
        credentialBackedUp: boolean().notNull(),
        transports: text(),
    },
    (table) => [
        primaryKey({
            columns: [table.userId, table.credentialID],
            name: "Authenticator_pkey",
        }),
        unique("Authenticator_credentialID_key").on(table.credentialID),
    ],
);

export const budgetInStash = stash.table.withRLS(
    "budget",
    {
        id: text().default(sql`stash.generate_ulid(NULL::text)`).primaryKey(),
        user: text()
            .notNull()
            .references(() => userInStash.id, { onDelete: "cascade" }),
        name: text().notNull(),
        direction: text().notNull(),
        amount: customType<{ data: string }>({
            dataType: () => "stash.wealth_money",
        })().notNull(),
        currency: customType<{ data: string }>({
            dataType: () => "stash.wealth_currency",
        })()
            .default("'AUD'")
            .notNull(),
        frequency: customType<{ data: string }>({
            dataType: () => "stash.wealth_frequency",
        })().notNull(),
        next_due: date().notNull(),
        additional_dates: date()
            .array()
            .default(sql`ARRAY[]::date[]`)
            .notNull(),
        excluded_dates: date().array().default(sql`ARRAY[]::date[]`).notNull(),
        deleted_at: timestamp({ mode: "string", withTimezone: true }),
        created_at: timestamp({ mode: "string", withTimezone: true })
            .default(sql`now()`)
            .notNull(),
    },
    (table) => [
        uniqueIndex("budget_owner_id").using(
            "btree",
            table.user.asc().nullsLast(),
            table.id.asc().nullsLast(),
        ),
        check(
            "budget_recurrence_exceptions_check",
            sql`cardinality(additional_dates) <= 100 AND cardinality(excluded_dates) <= 100 AND array_position(additional_dates, NULL) IS NULL AND array_position(excluded_dates, NULL) IS NULL`,
        ),
        check(
            "budget_direction_check",
            sql`(direction = ANY (ARRAY['income'::text, 'expense'::text]))`,
        ),
        check(
            "budget_id_ulid",
            sql`(id ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'::text)`,
        ),
        check(
            "budget_name_check",
            sql`((length(name) >= 1) AND (length(name) <= 160))`,
        ),
    ],
);

export const budget_allocationInStash = stash.table.withRLS(
    "budget_allocation",
    {
        id: text().default(sql`stash.generate_ulid(NULL::text)`).primaryKey(),
        user: text()
            .notNull()
            .references(() => userInStash.id, { onDelete: "cascade" }),
        name: text().notNull(),
        preset: text().notNull(),
        mode: text().notNull(),
        amount: numeric({ precision: 14, scale: 2 }).notNull(),
        currency: text().default("AUD").notNull(),
        account_id: text(),
        goal_id: text(),
        enabled: boolean().default(true).notNull(),
        deleted_at: timestamp({ mode: "string", withTimezone: true }),
        updated_at: timestamp({ mode: "string", withTimezone: true })
            .default(sql`now()`)
            .notNull(),
    },
    (table) => [
        foreignKey({
            columns: [table.user, table.account_id],
            foreignColumns: [
                redbark_accountInStash.user,
                redbark_accountInStash.id,
            ],
            name: "budget_allocation_account_id_fkey",
        }).onDelete("set null"),
        foreignKey({
            columns: [table.user, table.goal_id],
            foreignColumns: [wealth_goalInStash.user, wealth_goalInStash.id],
            name: "budget_allocation_goal_id_fkey",
        }).onDelete("set null"),
        index("budget_allocation_account").using(
            "btree",
            table.account_id.asc().nullsLast(),
        ),
        uniqueIndex("budget_allocation_goal")
            .using(
                "btree",
                table.user.asc().nullsLast(),
                table.goal_id.asc().nullsLast(),
            )
            .where(sql`(deleted_at IS NULL)`),
        index("budget_allocation_goal_reference").using(
            "btree",
            table.goal_id.asc().nullsLast(),
        ),
        index("budget_allocation_owner")
            .using("btree", table.user.asc().nullsLast())
            .where(sql`(deleted_at IS NULL)`),
        index("budget_allocation_owner_account_idx").using(
            "btree",
            table.user.asc().nullsLast(),
            table.account_id.asc().nullsLast(),
        ),
        index("budget_allocation_owner_goal_idx").using(
            "btree",
            table.user.asc().nullsLast(),
            table.goal_id.asc().nullsLast(),
        ),
        uniqueIndex("budget_allocation_preset")
            .using(
                "btree",
                table.user.asc().nullsLast(),
                table.currency.asc().nullsLast(),
                table.preset.asc().nullsLast(),
            )
            .where(sql`((preset <> 'custom'::text) AND (deleted_at IS NULL))`),
        uniqueIndex("budget_allocation_remainder")
            .using(
                "btree",
                table.user.asc().nullsLast(),
                table.currency.asc().nullsLast(),
            )
            .where(
                sql`((mode = 'remainder'::text) AND enabled AND (deleted_at IS NULL))`,
            ),
        check(
            "budget_allocation_currency_check",
            sql`${table.currency} ~ '^[A-Z]{3}$'`,
        ),
        check(
            "budget_allocation_amount_check",
            sql`((amount >= (0)::numeric) AND (amount <= (1000000000)::numeric))`,
        ),
        check(
            "budget_allocation_check",
            sql`((mode <> 'percent'::text) OR (amount <= (100)::numeric))`,
        ),
        check(
            "budget_allocation_check1",
            sql`((mode <> 'remainder'::text) OR (amount = (0)::numeric))`,
        ),
        check(
            "budget_allocation_id_ulid",
            sql`(id ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'::text)`,
        ),
        check(
            "budget_allocation_mode_check",
            sql`(mode = ANY (ARRAY['fixed'::text, 'percent'::text, 'remainder'::text]))`,
        ),
        check(
            "budget_allocation_name_check",
            sql`((length(name) >= 1) AND (length(name) <= 160))`,
        ),
        check(
            "budget_allocation_preset_check",
            sql`(preset = ANY (ARRAY['cash_savings'::text, 'emergency_fund'::text, 'holiday'::text, 'investments'::text, 'custom'::text]))`,
        ),
    ],
);

export const budget_assignmentInStash = stash.table.withRLS(
    "budget_assignment",
    {
        user: text()
            .notNull()
            .references(() => userInStash.id, { onDelete: "cascade" }),
        source_key: text().notNull(),
        category: text().notNull(),
        merchant: text().default("").notNull(),
        account_id: text(),
        funding_source_key: text(),
        updated_at: timestamp({ mode: "string", withTimezone: true })
            .default(sql`now()`)
            .notNull(),
        priority: text().default("flexible").notNull(),
        id: text().default(sql`stash.generate_ulid(NULL::text)`).primaryKey(),
        extra_monthly_payment: numeric({ precision: 14, scale: 2 })
            .default("0")
            .notNull(),
        payee_id: text(),
        description: text().default("").notNull(),
        tags: text().array().default([]).notNull(),
        show_in_bills_calendar: boolean().default(true).notNull(),
        notify_upcoming_payments: boolean().default(false).notNull(),
    },
    (table) => [
        foreignKey({
            columns: [table.user, table.account_id],
            foreignColumns: [
                redbark_accountInStash.user,
                redbark_accountInStash.id,
            ],
            name: "budget_assignment_account_id_fkey",
        }).onDelete("set null"),
        foreignKey({
            columns: [table.user, table.payee_id],
            foreignColumns: [payeeInStash.user, payeeInStash.id],
            name: "budget_assignment_payee_owner",
        }),
        index("budget_assignment_account").using(
            "btree",
            table.account_id.asc().nullsLast(),
        ),
        index("budget_assignment_owner_account_idx").using(
            "btree",
            table.user.asc().nullsLast(),
            table.account_id.asc().nullsLast(),
        ),
        index("budget_assignment_payee")
            .using(
                "btree",
                table.user.asc().nullsLast(),
                table.payee_id.asc().nullsLast(),
            )
            .where(sql`(payee_id IS NOT NULL)`),
        unique("budget_assignment_user_source_key_key").on(
            table.user,
            table.source_key,
        ),
        check(
            "budget_assignment_category_check",
            sql`((length(category) >= 1) AND (length(category) <= 100))`,
        ),
        check(
            "budget_assignment_description_check",
            sql`(length(description) <= 2000)`,
        ),
        check(
            "budget_assignment_extra_payment_check",
            sql`((extra_monthly_payment >= (0)::numeric) AND (extra_monthly_payment <= (1000000000)::numeric) AND ((extra_monthly_payment = (0)::numeric) OR (source_key ~~ 'liability:%'::text)))`,
        ),
        check(
            "budget_assignment_funding_source_key_check",
            sql`(funding_source_key ~ '^(employment|rental|budget):.+$'::text)`,
        ),
        check(
            "budget_assignment_id_ulid",
            sql`(id ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'::text)`,
        ),
        check(
            "budget_assignment_merchant_check",
            sql`(length(merchant) <= 160)`,
        ),
        check(
            "budget_assignment_priority_check",
            sql`(priority = ANY (ARRAY['essential'::text, 'important'::text, 'flexible'::text, 'optional'::text]))`,
        ),
        check(
            "budget_assignment_source_key_check",
            sql`(source_key ~ '^(employment|rental|liability|budget):.+$'::text)`,
        ),
        check("budget_assignment_tags_check", sql`(cardinality(tags) <= 20)`),
        check(
            "budget_assignment_tags_valid",
            sql`stash.stash_budget_tags_valid(tags)`,
        ),
    ],
);

export const budget_editor_stateInStash = stash.table.withRLS(
    "budget_editor_state",
    {
        user: text()
            .primaryKey()
            .references(() => userInStash.id, { onDelete: "cascade" }),
        revision: text().default("initial").notNull(),
        category_order: text().array().default([]).notNull(),
        item_order: text().array().default([]).notNull(),
        visible_columns: text()
            .array()
            .default([
                "merchant",
                "amount",
                "cadence",
                "percent",
                "account",
                "priority",
                "status",
            ])
            .notNull(),
        updated_at: timestamp({ mode: "string", withTimezone: true })
            .default(sql`now()`)
            .notNull(),
        show_category_totals: boolean().default(false).notNull(),
        show_cents: boolean().default(true).notNull(),
        payday_source: text().default("all:fortnight").notNull(),
    },
    () => [
        check(
            "budget_editor_payday_source_check",
            sql`((length(payday_source) <= 160) AND (payday_source ~ '^(all:(fortnight|month)|(employment|rental|budget):[a-zA-Z0-9_-]+)$'::text))`,
        ),
        check(
            "budget_editor_state_order_limits_check",
            sql`((cardinality(category_order) <= 11000) AND (cardinality(item_order) <= 1000))`,
        ),
        check(
            "budget_editor_state_visible_columns_check",
            sql`(visible_columns <@ ARRAY['merchant'::text, 'amount'::text, 'cadence'::text, 'percent'::text, 'monthly'::text, 'weekly'::text, 'yearly'::text, 'account'::text, 'priority'::text, 'status'::text])`,
        ),
    ],
);

export const budget_matching_ruleInStash = stash.table.withRLS(
    "budget_matching_rule",
    {
        id: text().default(sql`stash.generate_ulid(NULL::text)`).primaryKey(),
        user: text()
            .notNull()
            .references(() => userInStash.id, { onDelete: "cascade" }),
        source_key: text().notNull(),
        name: text().notNull(),
        enabled: boolean().default(true).notNull(),
        currency: text().notNull(),
        conditions: jsonb().notNull(),
        seed_transactions: jsonb().default([]).notNull(),
        created_at: timestamp({ mode: "string", withTimezone: true })
            .default(sql`now()`)
            .notNull(),
        updated_at: timestamp({ mode: "string", withTimezone: true })
            .default(sql`now()`)
            .notNull(),
    },
    (table) => [
        unique("budget_matching_rule_owner_id_key").on(table.user, table.id),
        unique("budget_matching_rule_user_source_key_key").on(
            table.user,
            table.source_key,
        ),
        check(
            "budget_matching_rule_conditions_check",
            sql`(jsonb_typeof(conditions) = 'object'::text)`,
        ),
        check(
            "budget_matching_rule_currency_check",
            sql`(currency ~ '^[A-Z]{3}$'::text)`,
        ),
        check(
            "budget_matching_rule_id_ulid",
            sql`(id ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'::text)`,
        ),
        check(
            "budget_matching_rule_name_check",
            sql`((length(name) >= 1) AND (length(name) <= 160))`,
        ),
        check(
            "budget_matching_rule_seed_transactions_check",
            sql`((jsonb_typeof(seed_transactions) = 'array'::text) AND (jsonb_array_length(seed_transactions) <= 50))`,
        ),
        check(
            "budget_matching_rule_source_key_check",
            sql`(source_key ~ '^(budget|liability):[a-zA-Z0-9_-]+$'::text)`,
        ),
    ],
);

export const bill_payment_matchInStash = stash.table.withRLS(
    "bill_payment_match",
    {
        user: text().notNull(),
        transaction_id: text()
            .notNull()
            .references(() => redbark_transactionInStash.id, {
                onDelete: "cascade",
            }),
        rule_id: text().notNull(),
        paid_on: date().notNull(),
        amount: numeric().notNull(),
    },
    (table) => [
        primaryKey({ columns: [table.user, table.transaction_id] }),
        foreignKey({
            columns: [table.user, table.rule_id],
            foreignColumns: [
                budget_matching_ruleInStash.user,
                budget_matching_ruleInStash.id,
            ],
        }).onDelete("cascade"),
        index("bill_payment_match_window_idx").on(table.user, table.paid_on),
        index("bill_payment_match_rule_idx").on(table.rule_id),
        index("bill_payment_match_transaction_idx").on(table.transaction_id),
        check(
            "bill_payment_match_amount_check",
            sql`${table.amount}>0 AND ${table.amount}<'Infinity'::numeric`,
        ),
        pgPolicy("stash_server_access", {
            to: "stash_app",
            using: sql`true`,
            withCheck: sql`true`,
        }),
    ],
);

export const dividendInStash = stash.table.withRLS(
    "dividend",
    {
        id: text().default(sql`stash.generate_ulid(NULL::text)`).primaryKey(),
        user: text()
            .notNull()
            .references(() => userInStash.id, { onDelete: "cascade" }),
        holding_id: text().notNull(),
        amount: customType<{ data: string }>({
            dataType: () => "stash.wealth_money",
        })().notNull(),
        franking: customType<{ data: string }>({
            dataType: () => "stash.wealth_money",
        })().notNull(),
        withheld: customType<{ data: string }>({
            dataType: () => "stash.wealth_money",
        })().notNull(),
        date: date().notNull(),
        created_at: timestamp({ mode: "string", withTimezone: true })
            .default(sql`now()`)
            .notNull(),
    },
    (table) => [
        foreignKey({
            columns: [table.user, table.holding_id],
            foreignColumns: [holdingInStash.user, holdingInStash.id],
            name: "dividend_user_holding_id_fkey",
        }),
        index("dividend_holding_idx").using(
            "btree",
            table.user.asc().nullsLast(),
            table.holding_id.asc().nullsLast(),
        ),
        index("dividend_owner").using(
            "btree",
            table.user.asc().nullsLast(),
            table.id.asc().nullsLast(),
        ),
        check(
            "dividend_check",
            sql`((withheld)::numeric <= (amount)::numeric)`,
        ),
        check(
            "dividend_id_ulid",
            sql`(id ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'::text)`,
        ),
    ],
);

export const employerInStash = stash.table.withRLS(
    "employer",
    {
        id: text().default(sql`stash.generate_ulid(NULL::text)`).primaryKey(),
        legal_name: text(),
        au_abn: text(),
        domain: text(),
        modified_at: timestamp({ mode: "string", withTimezone: true }),
        created_at: timestamp({ mode: "string", withTimezone: true })
            .default(sql`now()`)
            .notNull(),
        deleted_at: timestamp({ mode: "string", withTimezone: true }),
        user: text().references(() => userInStash.id, { onDelete: "cascade" }),
    },
    (table) => [
        index("employer_income_owner").using(
            "btree",
            table.user.asc().nullsLast(),
            table.id.asc().nullsLast(),
        ),
        check(
            "employer_id_ulid",
            sql`(id ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'::text)`,
        ),
    ],
);

export const employmentInStash = stash.table.withRLS(
    "employment",
    {
        id: text().default(sql`stash.generate_ulid(NULL::text)`).primaryKey(),
        user: text()
            .notNull()
            .references(() => userInStash.id, {
                onDelete: "cascade",
                onUpdate: "cascade",
            }),
        type: employment_typeInStash().notNull(),
        status: employment_statusInStash().notNull(),
        start_date: date().notNull(),
        resign_date: date(),
        end_date: date(),
        employer: text().references(() => employerInStash.id, {
            onDelete: "set null",
            onUpdate: "cascade",
        }),
        annual_salary: numeric({ precision: 18, scale: 2 }),
        pay_day_of_month: smallint(),
        pay_day_of_week: smallint(),
        pay_frequency: salary_frequencyInStash().notNull(),
        net_pay: numeric({ precision: 18, scale: 2 }),
        pay_currency: text().default("AUD").notNull(),
        modified_at: timestamp({ mode: "string", withTimezone: true }),
        created_at: timestamp({ mode: "string", withTimezone: true })
            .default(sql`now()`)
            .notNull(),
        deleted_at: timestamp({ mode: "string", withTimezone: true }),
        annual_bonus_amount: numeric({ precision: 18, scale: 2 }),
        annual_bonus_pay_frequency: money_frequencyInStash(),
        annual_bonus_percent: real(),
        au_tax_no_taxfree_threshold: boolean().default(false).notNull(),
        au_super_percent: real().default(12),
        linked_pay_account: text(),
        pay_day_of_month_2: smallint(),
        next_pay_date: date(),
        pro_rata_casual_hours: numeric({ precision: 6, scale: 1 }),
        pro_rata_casual_unit: text(),
        pro_rata_casual_period: text(),
        au_salary_sacrifice_amount: numeric({ precision: 16, scale: 2 }),
        au_salary_sacrifice_frequency: salary_frequencyInStash(),
        au_voluntary_super_amount: numeric({ precision: 16, scale: 2 }),
    },
    (table) => [
        foreignKey({
            columns: [table.user, table.linked_pay_account],
            foreignColumns: [
                redbark_accountInStash.user,
                redbark_accountInStash.id,
            ],
            name: "employment_linked_pay_account_fkey",
        })
            .onUpdate("cascade")
            .onDelete("set null"),
        index("employment_employer_idx").using(
            "btree",
            table.employer.asc().nullsLast(),
        ),
        index("employment_income_owner").using(
            "btree",
            table.user.asc().nullsLast(),
            table.id.asc().nullsLast(),
        ),
        index("employment_pay_account_idx").using(
            "btree",
            table.user.asc().nullsLast(),
            table.linked_pay_account.asc().nullsLast(),
        ),
        check(
            "employment_id_ulid",
            sql`(id ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'::text)`,
        ),
        check(
            "employment_income_amounts",
            sql`(((annual_salary IS NULL) OR ((annual_salary >= (0)::numeric) AND (annual_salary < 'Infinity'::numeric))) AND ((net_pay IS NULL) OR ((net_pay >= (0)::numeric) AND (net_pay < 'Infinity'::numeric))) AND ((annual_bonus_amount IS NULL) OR ((annual_bonus_amount >= (0)::numeric) AND (annual_bonus_amount < 'Infinity'::numeric))))`,
        ),
        check(
            "employment_income_dates",
            sql`(((end_date IS NULL) OR (end_date >= start_date)) AND ((resign_date IS NULL) OR (resign_date >= start_date)))`,
        ),
        check(
            "employment_income_days",
            sql`(((pay_day_of_week IS NULL) OR ((pay_day_of_week >= 0) AND (pay_day_of_week <= 6))) AND ((pay_day_of_month IS NULL) OR ((pay_day_of_month >= 1) AND (pay_day_of_month <= 31))) AND ((pay_day_of_month_2 IS NULL) OR ((pay_frequency = 'x2m'::stash.salary_frequency) AND (pay_day_of_month IS NOT NULL) AND ((pay_day_of_month_2 >= 1) AND (pay_day_of_month_2 <= 31)) AND (pay_day_of_month_2 <> pay_day_of_month))))`,
        ),
        check(
            "employment_income_rates",
            sql`(((annual_bonus_percent IS NULL) OR ((annual_bonus_percent >= (0)::double precision) AND (annual_bonus_percent <= (100)::double precision))) AND ((au_super_percent IS NULL) OR ((au_super_percent >= (0)::double precision) AND (au_super_percent <= (100)::double precision))))`,
        ),
        check(
            "employment_pro_rata_plan",
            sql`(((pro_rata_casual_hours IS NULL) AND (pro_rata_casual_unit IS NULL) AND (pro_rata_casual_period IS NULL)) OR ((pro_rata_casual_hours IS NOT NULL) AND (pro_rata_casual_unit IS NOT NULL) AND (pro_rata_casual_period IS NOT NULL) AND ((pro_rata_casual_hours >= (0)::numeric) AND (pro_rata_casual_hours <= (558)::numeric)) AND (pro_rata_casual_unit = ANY (ARRAY['hour'::text, 'day'::text])) AND (pro_rata_casual_period = ANY (ARRAY['week'::text, 'fortnight'::text, 'month'::text]))))`,
        ),
        check(
            "employment_salary_sacrifice_plan",
            sql`(((au_salary_sacrifice_amount IS NULL) AND (au_salary_sacrifice_frequency IS NULL)) OR ((au_salary_sacrifice_amount IS NOT NULL) AND (au_salary_sacrifice_frequency IS NOT NULL) AND (au_salary_sacrifice_amount > (0)::numeric) AND (au_salary_sacrifice_amount <= ('1000000000000'::bigint)::numeric)))`,
        ),
        check(
            "employment_voluntary_super_plan",
            sql`((au_voluntary_super_amount IS NULL) OR ((au_voluntary_super_amount > (0)::numeric) AND (au_voluntary_super_amount <= ('1000000000000'::bigint)::numeric)))`,
        ),
    ],
);

export const holdingInStash = stash.table.withRLS(
    "holding",
    {
        id: text().default(sql`stash.generate_ulid(NULL::text)`).primaryKey(),
        user: text()
            .notNull()
            .references(() => userInStash.id, { onDelete: "cascade" }),
        symbol: text().notNull(),
        name: text().notNull(),
        type: text().notNull(),
        currency: customType<{ data: string }>({
            dataType: () => "stash.wealth_currency",
        })()
            .default("'AUD'")
            .notNull(),
        units: customType<{ data: string }>({
            dataType: () => "stash.wealth_precision",
        })()
            .default("0")
            .notNull(),
        current_price: customType<{ data: string }>({
            dataType: () => "stash.wealth_precision",
        })().notNull(),
        price_date: date(),
        price_source: text().notNull().default("manual"),
        price_observed_at: timestamp({ mode: "string", withTimezone: true }),
        price_fx_date: date(),
        created_at: timestamp({ mode: "string", withTimezone: true })
            .default(sql`now()`)
            .notNull(),
    },
    (table) => [
        unique("holding_user_id_key").on(table.user, table.id),
        unique("holding_user_symbol_type_currency_key").on(
            table.user,
            table.symbol,
            table.type,
            table.currency,
        ),
        check(
            "holding_id_ulid",
            sql`(id ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'::text)`,
        ),
        check(
            "holding_name_check",
            sql`((length(name) >= 1) AND (length(name) <= 160))`,
        ),
        check(
            "holding_symbol_check",
            sql`((length(symbol) >= 1) AND (length(symbol) <= 32))`,
        ),
        check(
            "holding_type_check",
            sql`(type = ANY (ARRAY['share'::text, 'etf'::text, 'crypto'::text, 'managed-fund'::text, 'other'::text]))`,
        ),
        check(
            "holding_price_source_check",
            sql`${table.price_source} IN ('manual','stash_pro')`,
        ),
        check(
            "holding_pro_symbol",
            sql`${table.price_source}='manual' OR (${table.type}='crypto' AND ${table.symbol} IN ('BTC','ETH'))`,
        ),
    ],
);

export const income_assignmentInStash = stash.table.withRLS(
    "income_assignment",
    {
        user: text()
            .notNull()
            .references(() => userInStash.id, { onDelete: "cascade" }),
        provider: text().notNull(),
        connection_id: text().notNull(),
        account_id: text().default("").notNull(),
        transaction_id: text().notNull(),
        target_type: text().notNull(),
        target_id: text(),
        updated_at: timestamp({ mode: "string", withTimezone: true })
            .default(sql`now()`)
            .notNull(),
        id: text().default(sql`stash.generate_ulid(NULL::text)`).primaryKey(),
    },
    (table) => [
        unique(
            "income_assignment_user_provider_connection_id_account_id_tr_key",
        ).on(
            table.user,
            table.provider,
            table.connection_id,
            table.account_id,
            table.transaction_id,
        ),
        check(
            "income_assignment_check",
            sql`((target_type = ANY (ARRAY['employment'::text, 'rental'::text])) = (target_id IS NOT NULL))`,
        ),
        check(
            "income_assignment_id_ulid",
            sql`(id ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'::text)`,
        ),
        check(
            "income_assignment_provider_check",
            sql`(provider = ANY (ARRAY['bank'::text, 'stripe'::text]))`,
        ),
        check(
            "income_assignment_target_type_check",
            sql`(target_type = ANY (ARRAY['employment'::text, 'rental'::text, 'transfer'::text, 'ignore'::text]))`,
        ),
    ],
);

export const income_requestInStash = stash.table.withRLS(
    "income_request",
    {
        user: text()
            .notNull()
            .references(() => userInStash.id, { onDelete: "cascade" }),
        request_id: uuid().notNull(),
        command: jsonb().notNull(),
        result: jsonb().notNull(),
        created_at: timestamp({ mode: "string", withTimezone: true })
            .default(sql`now()`)
            .notNull(),
    },
    (table) => [
        primaryKey({
            columns: [table.user, table.request_id],
            name: "income_request_pkey",
        }),
        index("income_request_rate").using(
            "btree",
            table.user.asc().nullsLast(),
            table.created_at.desc().nullsFirst(),
        ),
    ],
);

export const income_ruleInStash = stash.table.withRLS(
    "income_rule",
    {
        id: text().default(sql`stash.generate_ulid(NULL::text)`).primaryKey(),
        user: text()
            .notNull()
            .references(() => userInStash.id, { onDelete: "cascade" }),
        name: text().notNull(),
        provider: text().notNull(),
        field: text().notNull(),
        metadata_key: text(),
        match: text().notNull(),
        pattern: text().notNull(),
        connection_id: text(),
        account_id: text(),
        target_type: text().notNull(),
        target_id: text(),
        enabled: boolean().default(true).notNull(),
        deleted_at: timestamp({ mode: "string", withTimezone: true }),
        created_at: timestamp({ mode: "string", withTimezone: true })
            .default(sql`now()`)
            .notNull(),
    },
    (table) => [
        index("income_rule_owner")
            .using(
                "btree",
                table.user.asc().nullsLast(),
                table.id.asc().nullsLast(),
            )
            .where(sql`(deleted_at IS NULL)`),
        index("income_rule_owner_all_idx").using(
            "btree",
            table.user.asc().nullsLast(),
            table.id.asc().nullsLast(),
        ),
        check(
            "income_rule_check",
            sql`((field = 'metadata'::text) = (metadata_key IS NOT NULL))`,
        ),
        check(
            "income_rule_check1",
            sql`((provider <> 'bank'::text) OR (field = 'description'::text))`,
        ),
        check(
            "income_rule_check2",
            sql`((field <> 'customerId'::text) OR (match = 'exact'::text))`,
        ),
        check(
            "income_rule_check3",
            sql`((target_type = ANY (ARRAY['employment'::text, 'rental'::text])) = (target_id IS NOT NULL))`,
        ),
        check(
            "income_rule_field_check",
            sql`(field = ANY (ARRAY['description'::text, 'customerId'::text, 'metadata'::text]))`,
        ),
        check(
            "income_rule_id_ulid",
            sql`(id ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'::text)`,
        ),
        check(
            "income_rule_match_check",
            sql`(match = ANY (ARRAY['exact'::text, 'contains'::text]))`,
        ),
        check(
            "income_rule_metadata_key_check",
            sql`((length(metadata_key) >= 1) AND (length(metadata_key) <= 40))`,
        ),
        check(
            "income_rule_name_check",
            sql`((length(name) >= 1) AND (length(name) <= 160))`,
        ),
        check(
            "income_rule_pattern_check",
            sql`((length(pattern) >= 1) AND (length(pattern) <= 200))`,
        ),
        check(
            "income_rule_provider_check",
            sql`(provider = ANY (ARRAY['bank'::text, 'stripe'::text]))`,
        ),
        check(
            "income_rule_target_type_check",
            sql`(target_type = ANY (ARRAY['employment'::text, 'rental'::text, 'transfer'::text]))`,
        ),
    ],
);

export const instance_configInStash = stash.table.withRLS(
    "instance_config",
    {
        singleton: boolean().default(true).primaryKey(),
        country: text().default("").notNull(),
        region: text().default("").notNull(),
        is_setup_complete: boolean().default(false),
        updated_at: timestamp({ mode: "string", withTimezone: true })
            .default(sql`now()`)
            .notNull(),
        currency: text().default("AUD").notNull(),
        is_stash_api_enabled: boolean().default(false).notNull(),
        is_redbark_api_enabled: boolean().default(true).notNull(),
        is_coinmarketcap_api_enabled: boolean().default(false).notNull(),
        is_brandfetch_api_enabled: boolean().default(false).notNull(),
        is_logo_contribution_enabled: boolean().default(true).notNull(),
        merchant_contributions_enabled: boolean().default(true).notNull(),
        is_automatic_issue_reporting_enabled: boolean().default(true).notNull(),
        is_anonymous_telemetry_enabled: boolean().default(true).notNull(),
        is_goldapi_api_enabled: boolean().default(false).notNull(),
        is_openai_api_enabled: boolean().default(false).notNull(),
        is_stripe_api_enabled: boolean().default(false).notNull(),
        stash_api_key: text(),
        redbark_api_key: text(),
        coinmarketcap_api_key: text(),
        brandfetch_api_key: text(),
        brandfetch_client_id: text(),
        goldapi_api_key: text(),
        openai_api_key: text(),
        stash_pro_product_key: text(),
        timezone: text(),
        date_format: text().default("DD/MM/YYYY").notNull(),
        time_format: text().default("h:mm a").notNull(),
        instance_name: text().default("Stash"),
        instance_url: text(),
        is_network_use_dns_cache: boolean().default(true),
        network_dns_cache_min_ttl: bigint({ mode: "number" }).default(0),
        network_dns_cache_max_ttl: bigint({ mode: "number" }).default(-1),
        is_network_use_custom_dns_resolver: boolean().default(true),
        network_custom_dns_resolver_ipv4_primary: text().default("1.1.1.1"),
        network_custom_dns_resolver_ipv4_secondary: text().default("1.0.0.1"),
        network_custom_dns_resolver_ipv6_primary: text().default(
            "2606:4700:4700::1111",
        ),
        network_custom_dns_resolver_ipv6_secondary: text().default(
            "2606:4700:4700::1001",
        ),
        is_network_force_ipv4_resolution: boolean().default(false),
        is_network_api_request_timeout_secs: bigint({ mode: "number" }).default(
            30,
        ),
        is_digest_enabled: boolean().default(false),
        digest_day: bigint({ mode: "number" }).default(2),
        digest_hour: bigint({ mode: "number" }).default(18),
        is_notify_discord_provider_enabled: boolean().default(false),
        notify_discord_bot_username: text(),
        notify_discord_bot_avatar_url: text(),
        notify_discord_mention_role_id: text(),
        notify_discord_use_thread_id: text(),
        is_notify_discord_use_mentions: boolean().default(true),
        is_notify_email_provider_enabled: boolean().default(false),
        notify_email_sender_email: text(),
        notify_email_resend_api_key: text(),
        is_notify_sms_provider_enabled: boolean().default(false),
        notify_sms_twilio_account_sid: text(),
        notify_sms_twilio_sender_number: text(),
        notify_sms_twilio_auth_token: text(),
        is_notify_webpush_provider_enabled: boolean().default(false),
        notify_webpush_vapid_contact_email: text(),
        notify_webpush_vapid_public_key: text(),
        notify_webpush_vapid_subject: text(),
        is_version_check_enabled: boolean().default(true),
        version: integer().default(0).notNull(),
        notify_webpush_vapid_private_key: text(),
    },
    () => [
        check("instance_config_singleton_check", sql`singleton`),
        check("instance_config_version_check", sql`version >= 0`),
        check("instance_config_currency_check", sql`currency ~ '^[A-Z]{3}$'`),
        check(
            "instance_config_country_check",
            sql`country = '' OR country ~ '^[A-Z]{2}$'`,
        ),
        check(
            "instance_config_region_check",
            sql`length(region) <= 100 AND (country <> '' OR region = '')`,
        ),
        check(
            "instance_config_redbark_enabled_check",
            sql`is_redbark_api_enabled`,
        ),
        check(
            "instance_config_date_format_check",
            sql`date_format IN ('DD/MM/YYYY', 'MM/DD/YYYY')`,
        ),
        check(
            "instance_config_time_format_check",
            sql`time_format IN ('HH:mm', 'h:mm a')`,
        ),
    ],
);

export const liabilityInStash = stash.table.withRLS(
    "liability",
    {
        id: text().default(sql`stash.generate_ulid(NULL::text)`).primaryKey(),
        user: text()
            .notNull()
            .references(() => userInStash.id, {
                onDelete: "cascade",
                onUpdate: "cascade",
            }),
        name: text(),
        type: liability_typeInStash().notNull(),
        start_date: date(),
        interest_freq: smallint().default(12).notNull(),
        interest_rate_annum: real(),
        start_balance: real().notNull(),
        min_payment_amount: real(),
        min_payment_freq: money_frequencyInStash().default("month"),
        accelarated_payment_rate: real().default(0).notNull(),
        linked_account: text(),
        modified_at: timestamp({ mode: "string", withTimezone: true }),
        created_at: timestamp({ mode: "string", withTimezone: true })
            .default(sql`now()`)
            .notNull(),
        deleted_at: timestamp({ mode: "string", withTimezone: true }),
        wealth_start_balance: numeric({ precision: 18, scale: 2 }),
        current_balance: numeric({ precision: 18, scale: 2 }),
        wealth_minimum_payment: numeric({ precision: 18, scale: 2 }),
        wealth_interest_rate: numeric({ precision: 8, scale: 4 }),
        currency: text().default("AUD").notNull(),
        wealth_type: text(),
        wealth_frequency: text(),
        balance_source: text().default("manual").notNull(),
        next_payment_date: date(),
        end_date: date(),
        repayment_type: text(),
        rate_type: text(),
        synced_fields: text().array().default([]).notNull(),
        credit_minimum_percentage: numeric(),
        credit_minimum_floor: numeric(),
    },
    (table) => [
        foreignKey({
            columns: [table.user, table.linked_account],
            foreignColumns: [
                redbark_accountInStash.user,
                redbark_accountInStash.id,
            ],
            name: "liability_linked_account_fkey",
        })
            .onUpdate("cascade")
            .onDelete("set null"),
        index("liability_linked_account_idx").using(
            "btree",
            table.user.asc().nullsLast(),
            table.linked_account.asc().nullsLast(),
        ),
        uniqueIndex("liability_owner_id").using(
            "btree",
            table.user.asc().nullsLast(),
            table.id.asc().nullsLast(),
        ),
        check(
            "liability_balance_source_check",
            sql`(balance_source = ANY (ARRAY['manual'::text, 'bank'::text]))`,
        ),
        check(
            "liability_bank_source_link",
            sql`((balance_source = 'manual'::text) OR (linked_account IS NOT NULL))`,
        ),
        check(
            "liability_credit_minimum_rule",
            sql`(((credit_minimum_percentage IS NULL) AND (credit_minimum_floor IS NULL)) OR ((credit_minimum_percentage IS NOT NULL) AND (credit_minimum_percentage > (0)::numeric) AND (credit_minimum_percentage <= (100)::numeric) AND (scale(credit_minimum_percentage) <= 3) AND ((credit_minimum_floor IS NULL) OR ((credit_minimum_floor >= (0)::numeric) AND (credit_minimum_floor <= ('1000000000000'::bigint)::numeric) AND (scale(credit_minimum_floor) <= 2))) AND (COALESCE(wealth_type, (type)::text) = ANY (ARRAY['credit'::text, 'credit_card'::text])) AND (wealth_frequency IS NOT NULL) AND (wealth_frequency = 'month'::text) AND (NOT ('minimumPayment'::text = ANY (synced_fields)))))`,
        ),
        check(
            "liability_id_ulid",
            sql`(id ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'::text)`,
        ),
        check(
            "liability_rate_type_check",
            sql`(rate_type = ANY (ARRAY['FIXED'::text, 'VARIABLE'::text]))`,
        ),
        check(
            "liability_repayment_type_check",
            sql`(repayment_type = ANY (ARRAY['PRINCIPAL_AND_INTEREST'::text, 'INTEREST_ONLY'::text]))`,
        ),
        check(
            "liability_synced_fields_check",
            sql`(synced_fields <@ ARRAY['interestRate'::text, 'startBalance'::text, 'startDate'::text, 'endDate'::text, 'minimumPayment'::text, 'repaymentType'::text, 'rateType'::text])`,
        ),
        check(
            "liability_wealth_values",
            sql`(((wealth_start_balance IS NULL) OR ((wealth_start_balance >= (0)::numeric) AND (wealth_start_balance < 'Infinity'::numeric))) AND ((current_balance IS NULL) OR ((current_balance >= (0)::numeric) AND (current_balance < 'Infinity'::numeric))) AND ((wealth_minimum_payment IS NULL) OR ((wealth_minimum_payment >= (0)::numeric) AND (wealth_minimum_payment < 'Infinity'::numeric))) AND ((wealth_interest_rate IS NULL) OR ((wealth_interest_rate >= (0)::numeric) AND (wealth_interest_rate <= (100)::numeric))) AND (currency ~ '^[A-Z]{3}$'::text) AND ((wealth_type IS NULL) OR (wealth_type = ANY (ARRAY['mortgage'::text, 'vehicle'::text, 'personal'::text, 'credit'::text, 'other'::text]))) AND ((wealth_frequency IS NULL) OR (wealth_frequency = ANY (ARRAY['week'::text, 'fortnight'::text, 'month'::text, 'two-months'::text, 'quarter'::text, 'year'::text]))))`,
        ),
    ],
);

export const liability_observationInStash = stash.table.withRLS(
    "liability_observation",
    {
        id: text().default(sql`stash.generate_ulid()`).primaryKey(),
        user: text()
            .notNull()
            .references(() => userInStash.id, { onDelete: "cascade" }),
        liability_id: text().notNull(),
        currency: customType<{ data: string }>({
            dataType: () => "stash.wealth_currency",
        })().notNull(),
        date: date().notNull(),
        observed_at: timestamp({
            mode: "string",
            withTimezone: true,
        }).notNull(),
        balance: numeric(),
        interest_rate: numeric(),
        source: text().notNull(),
    },
    (table) => [
        foreignKey({
            columns: [table.user, table.liability_id],
            foreignColumns: [liabilityInStash.user, liabilityInStash.id],
            name: "liability_observation_user_liability_id_fkey",
        }).onDelete("cascade"),
        index("liability_observation_owner_date").using(
            "btree",
            table.user.asc().nullsLast(),
            table.date.asc().nullsLast(),
            table.id.asc().nullsLast(),
        ),
        unique(
            "liability_observation_liability_id_source_currency_date_key",
        ).on(table.liability_id, table.source, table.currency, table.date),
        check(
            "liability_observation_balance_check",
            sql`((balance >= (0)::numeric) AND (balance < 'Infinity'::numeric))`,
        ),
        check(
            "liability_observation_check",
            sql`((balance IS NOT NULL) OR (interest_rate IS NOT NULL))`,
        ),
        check(
            "liability_observation_interest_rate_check",
            sql`((interest_rate >= (0)::numeric) AND (interest_rate <= (100)::numeric))`,
        ),
        check(
            "liability_observation_source_check",
            sql`(source = ANY (ARRAY['bank-balance'::text, 'bank-rate'::text, 'manual'::text, 'payment'::text]))`,
        ),
    ],
);

export const liability_paymentInStash = stash.table.withRLS(
    "liability_payment",
    {
        id: text().default(sql`stash.generate_ulid(NULL::text)`).primaryKey(),
        user: text()
            .notNull()
            .references(() => userInStash.id, { onDelete: "cascade" }),
        liability_id: text().notNull(),
        principal: customType<{ data: string }>({
            dataType: () => "stash.wealth_money",
        })().notNull(),
        interest: customType<{ data: string }>({
            dataType: () => "stash.wealth_money",
        })().notNull(),
        fees: customType<{ data: string }>({
            dataType: () => "stash.wealth_money",
        })().notNull(),
        date: date().notNull(),
        created_at: timestamp({ mode: "string", withTimezone: true })
            .default(sql`now()`)
            .notNull(),
    },
    (table) => [
        foreignKey({
            columns: [table.user, table.liability_id],
            foreignColumns: [liabilityInStash.user, liabilityInStash.id],
            name: "liability_payment_user_liability_id_fkey",
        }),
        index("liability_payment_chronology").using(
            "btree",
            table.user.asc().nullsLast(),
            table.liability_id.asc().nullsLast(),
            table.date.desc().nullsFirst(),
        ),
        index("liability_payment_owner").using(
            "btree",
            table.user.asc().nullsLast(),
            table.id.asc().nullsLast(),
        ),
        check(
            "liability_payment_id_ulid",
            sql`(id ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'::text)`,
        ),
    ],
);

export const merchantInStash = stash.table.withRLS(
    "merchant",
    {
        id: text().default(sql`stash.generate_ulid(NULL::text)`).primaryKey(),
        lookup_key: text().notNull(),
        merchant_name: text(),
        descriptor: text().notNull(),
        country_code: text(),
        identity: jsonb(),
        identified_at: timestamp({ mode: "string", withTimezone: true }),
        refresh_after: timestamp({ mode: "string", withTimezone: true }),
        last_seen_at: timestamp({ mode: "string", withTimezone: true })
            .default(sql`now()`)
            .notNull(),
        created_at: timestamp({ mode: "string", withTimezone: true })
            .default(sql`now()`)
            .notNull(),
    },
    (table) => [
        unique("merchant_lookup_key_key").on(table.lookup_key),
        check(
            "merchant_check",
            sql`((refresh_after IS NULL) OR (refresh_after >= (identified_at + '1 year'::interval)))`,
        ),
        check(
            "merchant_country_code_check",
            sql`(country_code ~ '^[A-Z]{2}$'::text)`,
        ),
        check(
            "merchant_id_ulid",
            sql`(id ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'::text)`,
        ),
        check(
            "merchant_identity_check",
            sql`((identity IS NULL) OR (jsonb_typeof(identity) = 'object'::text))`,
        ),
    ],
);

export const merchant_enrichment_jobInStash = stash.table.withRLS(
    "merchant_enrichment_job",
    {
        merchant_id: text()
            .primaryKey()
            .references(() => merchantInStash.id, { onDelete: "cascade" }),
        stage: text().default("identify").notNull(),
        state: text().default("pending").notNull(),
        available_at: timestamp({ mode: "string", withTimezone: true })
            .default(sql`now()`)
            .notNull(),
        attempts: integer().default(0).notNull(),
        owner: uuid(),
        lease_until: timestamp({ mode: "string", withTimezone: true }),
        last_error: text(),
        updated_at: timestamp({ mode: "string", withTimezone: true })
            .default(sql`now()`)
            .notNull(),
        research_attempt: smallint().default(0).notNull(),
        last_attempted_at: timestamp({ mode: "string", withTimezone: true }),
        last_completed_at: timestamp({ mode: "string", withTimezone: true }),
    },
    (table) => [
        index("merchant_enrichment_idle_due")
            .using(
                "btree",
                table.available_at.asc().nullsLast(),
                table.merchant_id.asc().nullsLast(),
            )
            .where(sql`(state = 'idle'::text)`),
        index("merchant_enrichment_quota_cooldown")
            .using(
                "btree",
                table.stage.asc().nullsLast(),
                table.available_at.desc().nullsFirst(),
            )
            .where(sql`(last_error = 'provider_insufficient_quota'::text)`),
        index("merchant_enrichment_ready")
            .using(
                "btree",
                table.available_at.asc().nullsLast(),
                table.merchant_id.asc().nullsLast(),
            )
            .where(sql`(state <> 'idle'::text)`),
        check(
            "merchant_enrichment_job_research_attempt_check",
            sql`((research_attempt >= 0) AND (research_attempt <= 1))`,
        ),
        check(
            "merchant_enrichment_job_stage_check",
            sql`(stage = ANY (ARRAY['identify'::text, 'fallback'::text, 'logo'::text]))`,
        ),
        check(
            "merchant_enrichment_job_state_check",
            sql`(state = ANY (ARRAY['pending'::text, 'processing'::text, 'idle'::text]))`,
        ),
    ],
);

export const merchant_logoInStash = stash.table.withRLS(
    "merchant_logo",
    {
        merchant_id: text()
            .primaryKey()
            .references(() => merchantInStash.id, { onDelete: "cascade" }),
        content: customType<{ data: Buffer; driverData: Buffer }>({
            dataType: () => "bytea",
        })().notNull(),
        content_type: text().notNull(),
        sha256: text(),
        sha512: text().generatedAlwaysAs(
            sql`case when sha256 is null or sha256 = encode(sha256(content), 'hex') then encode(sha512(content), 'hex') end`,
        ),
        domain: text().notNull(),
        fetched_at: timestamp({ mode: "string", withTimezone: true })
            .default(sql`now()`)
            .notNull(),
        expires_at: timestamp({ mode: "string", withTimezone: true }).notNull(),
    },
    (table) => [
        index("merchant_logo_expiry").using(
            "btree",
            table.expires_at.asc().nullsLast(),
        ),
        check(
            "merchant_logo_content_check",
            sql`((octet_length(content) >= 12) AND (octet_length(content) <= 262144))`,
        ),
        check(
            "merchant_logo_content_type_check",
            sql`(content_type = ANY (ARRAY['image/webp'::text, 'image/png'::text, 'image/jpeg'::text]))`,
        ),
        check(
            "merchant_logo_sha256_check",
            sql`(sha256 ~ '^[a-f0-9]{64}$'::text)`,
        ),
    ],
);

export const merchant_provider_usageInStash = stash.table.withRLS(
    "merchant_provider_usage",
    {
        provider: text().notNull(),
        period: date().notNull(),
        used: integer().default(0).notNull(),
    },
    (table) => [
        primaryKey({
            columns: [table.provider, table.period],
            name: "merchant_provider_usage_pkey",
        }),
        check(
            "merchant_provider_usage_provider_check",
            sql`(provider = ANY (ARRAY['openai'::text, 'brandfetch_transaction'::text, 'brandfetch_transaction_day'::text]))`,
        ),
        check("merchant_provider_usage_used_check", sql`(used >= 0)`),
    ],
);

export const notification_deliveryInStash = stash.table.withRLS(
    "notification_delivery",
    {
        id: text().default(sql`stash.generate_ulid(NULL::text)`).primaryKey(),
        user: text()
            .notNull()
            .references(() => userInStash.id, { onDelete: "cascade" }),
        channel: text().notNull(),
        event: text().notNull(),
        dedupe_key: text().notNull(),
        device_id: text(),
        payload: jsonb().notNull(),
        status: text().default("pending").notNull(),
        attempts: integer().default(0).notNull(),
        available_at: timestamp({ mode: "string", withTimezone: true })
            .default(sql`now()`)
            .notNull(),
        lease_token: uuid(),
        lease_until: timestamp({ mode: "string", withTimezone: true }),
        error_code: text(),
        provider_id: text(),
        created_at: timestamp({ mode: "string", withTimezone: true })
            .default(sql`now()`)
            .notNull(),
        completed_at: timestamp({ mode: "string", withTimezone: true }),
    },
    (table) => [
        foreignKey({
            columns: [table.user, table.device_id],
            foreignColumns: [
                push_subscriptionInStash.user,
                push_subscriptionInStash.id,
            ],
            name: "notification_delivery_device_id_fkey",
        }).onDelete("set null"),
        index("notification_delivery_created_idx").using(
            "btree",
            table.created_at.desc().nullsFirst(),
        ),
        index("notification_delivery_device_idx").using(
            "btree",
            table.user.asc().nullsLast(),
            table.device_id.asc().nullsLast(),
        ),
        index("notification_delivery_due_idx")
            .using("btree", table.available_at.asc().nullsLast())
            .where(sql`(status = 'pending'::text)`),
        index("notification_delivery_user_idx").using(
            "btree",
            table.user.asc().nullsLast(),
            table.created_at.desc().nullsFirst(),
        ),
        unique("notification_delivery_user_channel_dedupe_key_key").on(
            table.user,
            table.channel,
            table.dedupe_key,
        ),
        check(
            "notification_delivery_channel_check",
            sql`(channel = ANY (ARRAY['email'::text, 'push'::text, 'discord'::text, 'sms'::text]))`,
        ),
        check(
            "notification_delivery_event_check",
            sql`(event = ANY (ARRAY['monthly_digest'::text, 'bill_due'::text, 'large_purchase'::text, 'rent_overdue'::text, 'test'::text, 'pro_issue'::text]))`,
        ),
        check(
            "notification_delivery_id_ulid",
            sql`(id ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'::text)`,
        ),
        check(
            "notification_delivery_payload_check",
            sql`(jsonb_typeof(payload) = 'object'::text)`,
        ),
        check(
            "notification_delivery_status_check",
            sql`(status = ANY (ARRAY['pending'::text, 'sending'::text, 'accepted'::text, 'failed'::text, 'uncertain'::text, 'cancelled'::text]))`,
        ),
    ],
);

export const notification_jobInStash = stash.table.withRLS(
    "notification_job",
    {
        id: boolean().default(true).primaryKey(),
        last_started_at: timestamp({ mode: "string", withTimezone: true }),
        last_finished_at: timestamp({ mode: "string", withTimezone: true }),
        status: text().default("never_run").notNull(),
        processed: integer().default(0).notNull(),
        failures: integer().default(0).notNull(),
    },
    () => [
        check("notification_job_id_check", sql`id`),
        check(
            "notification_job_status_check",
            sql`(status = ANY (ARRAY['never_run'::text, 'running'::text, 'complete'::text, 'failed'::text]))`,
        ),
    ],
);

export const notification_preferenceInStash = stash.table.withRLS(
    "notification_preference",
    {
        user: text()
            .primaryKey()
            .references(() => userInStash.id, { onDelete: "cascade" }),
        version: integer().default(0).notNull(),
        config: jsonb().default({}).notNull(),
        discord_webhook: text(),
        next_scan_at: timestamp({ mode: "string", withTimezone: true })
            .default(sql`now()`)
            .notNull(),
        enabled_at: timestamp({ mode: "string", withTimezone: true })
            .default(sql`now()`)
            .notNull(),
        updated_at: timestamp({ mode: "string", withTimezone: true })
            .default(sql`now()`)
            .notNull(),
    },
    (table) => [
        index("notification_preference_due_idx").using(
            "btree",
            table.next_scan_at.asc().nullsLast(),
        ),
        check(
            "notification_preference_config_check",
            sql`(jsonb_typeof(config) = 'object'::text)`,
        ),
    ],
);

export const other_assetInStash = stash.table.withRLS(
    "other_asset",
    {
        id: text().default(sql`stash.generate_ulid(NULL::text)`).primaryKey(),
        user: text()
            .notNull()
            .references(() => userInStash.id, { onDelete: "cascade" }),
        name: text().notNull(),
        currency: customType<{ data: string }>({
            dataType: () => "stash.wealth_currency",
        })()
            .default("'AUD'")
            .notNull(),
        purchase_value: customType<{ data: string }>({
            dataType: () => "stash.wealth_money",
        })().notNull(),
        current_value: customType<{ data: string }>({
            dataType: () => "stash.wealth_money",
        })().notNull(),
        valuation_date: date(),
        linked_liability: text(),
        deleted_at: timestamp({ mode: "string", withTimezone: true }),
        created_at: timestamp({ mode: "string", withTimezone: true })
            .default(sql`now()`)
            .notNull(),
        asset_type: text().default("other").notNull(),
        quantity_grams: numeric({ precision: 18, scale: 6 }),
        metal_price_id: uuid().references(() => precious_metal_priceInStash.id),
    },
    (table) => [
        foreignKey({
            columns: [table.user, table.linked_liability],
            foreignColumns: [liabilityInStash.user, liabilityInStash.id],
            name: "other_asset_user_linked_liability_fkey",
        }),
        index("other_asset_liability_idx").using(
            "btree",
            table.user.asc().nullsLast(),
            table.linked_liability.asc().nullsLast(),
        ),
        index("other_asset_metal_quote")
            .using("btree", table.metal_price_id.asc().nullsLast())
            .where(sql`(metal_price_id IS NOT NULL)`),
        index("other_asset_metal_sync")
            .using(
                "btree",
                table.currency.asc().nullsLast(),
                table.asset_type.asc().nullsLast(),
            )
            .where(
                sql`((deleted_at IS NULL) AND (asset_type <> 'other'::text))`,
            ),
        index("other_asset_owner").using(
            "btree",
            table.user.asc().nullsLast(),
            table.id.asc().nullsLast(),
        ),
        check(
            "other_asset_asset_type_check",
            sql`(asset_type = ANY (ARRAY['gold'::text, 'silver'::text, 'platinum'::text, 'other'::text]))`,
        ),
        check(
            "other_asset_id_ulid",
            sql`(id ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'::text)`,
        ),
        check(
            "other_asset_metal_quantity",
            sql`(((asset_type = 'other'::text) AND (quantity_grams IS NULL) AND (metal_price_id IS NULL)) OR ((asset_type <> 'other'::text) AND (quantity_grams IS NOT NULL) AND (quantity_grams > (0)::numeric) AND (quantity_grams <= (1000000)::numeric)))`,
        ),
        check(
            "other_asset_name_check",
            sql`((length(name) >= 1) AND (length(name) <= 160))`,
        ),
    ],
);

export const payeeInStash = stash.table.withRLS(
    "payee",
    {
        id: text().default(sql`stash.generate_ulid(NULL::text)`).primaryKey(),
        user: text()
            .notNull()
            .references(() => userInStash.id, { onDelete: "cascade" }),
        name: text().notNull(),
        normalized_name: text().generatedAlwaysAs(
            sql`lower(btrim(regexp_replace(name, '[[:space:]]+'::text, ' '::text, 'g'::text)))`,
        ),
        archived_at: timestamp({ mode: "string", withTimezone: true }),
        created_at: timestamp({ mode: "string", withTimezone: true })
            .default(sql`now()`)
            .notNull(),
        updated_at: timestamp({ mode: "string", withTimezone: true })
            .default(sql`now()`)
            .notNull(),
    },
    (table) => [
        unique("payee_user_id_key").on(table.user, table.id),
        unique("payee_user_normalized_name_key").on(
            table.user,
            table.normalized_name,
        ),
        check(
            "payee_id_check",
            sql`(id ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'::text)`,
        ),
        check(
            "payee_name_check",
            sql`((length(name) >= 1) AND (length(name) <= 160) AND (length(btrim(name)) > 0))`,
        ),
    ],
);

export const precious_metal_priceInStash = stash.table.withRLS(
    "precious_metal_price",
    {
        id: uuid().defaultRandom().primaryKey(),
        request_id: uuid()
            .notNull()
            .references(() => precious_metal_requestInStash.id),
        provider: text().default("goldapi").notNull(),
        metal: text().notNull(),
        currency: customType<{ data: string }>({
            dataType: () => "stash.wealth_currency",
        })().notNull(),
        price_date: date().notNull(),
        fetched_at: timestamp({ mode: "string", withTimezone: true })
            .default(sql`now()`)
            .notNull(),
        observed_at: timestamp({
            mode: "string",
            withTimezone: true,
        }).notNull(),
        market_open_at: timestamp({ mode: "string", withTimezone: true }),
        exchange: text(),
        provider_symbol: text(),
        unit: text().default("troy_ounce").notNull(),
        price_per_gram: numeric().notNull(),
        price_per_troy_ounce: numeric().notNull(),
        open_price: numeric({ precision: 24, scale: 8 }),
        previous_close_price: numeric({ precision: 24, scale: 8 }),
        low_price: numeric({ precision: 24, scale: 8 }),
        high_price: numeric({ precision: 24, scale: 8 }),
        change: numeric({ precision: 24, scale: 8 }),
        change_percent: numeric({ precision: 18, scale: 8 }),
        ask: numeric({ precision: 24, scale: 8 }),
        bid: numeric({ precision: 24, scale: 8 }),
        spread: jsonb(),
        day_range: jsonb(),
        price_per_unit: jsonb().notNull(),
        melt_price_per_gram: jsonb().notNull(),
        currency_info: jsonb().notNull(),
        raw_response: jsonb().notNull(),
    },
    (table) => [
        index("precious_metal_price_latest").using(
            "btree",
            table.currency.asc().nullsLast(),
            table.metal.asc().nullsLast(),
            table.observed_at.desc().nullsFirst(),
            table.price_date.desc().nullsFirst(),
        ),
        unique("precious_metal_price_provider_metal_currency_date_key").on(
            table.provider,
            table.metal,
            table.currency,
            table.price_date,
        ),
        unique("precious_metal_price_request_id_key").on(table.request_id),
        check(
            "precious_metal_price_currency_info_check",
            sql`(jsonb_typeof(currency_info) = 'object'::text)`,
        ),
        check(
            "precious_metal_price_melt_price_per_gram_check",
            sql`(jsonb_typeof(melt_price_per_gram) = 'object'::text)`,
        ),
        check(
            "precious_metal_price_metal_check",
            sql`(metal = ANY (ARRAY['XAU'::text, 'XAG'::text, 'XPT'::text]))`,
        ),
        check(
            "precious_metal_price_price_per_gram_check",
            sql`((price_per_gram > (0)::numeric) AND (price_per_gram < 'Infinity'::numeric))`,
        ),
        check(
            "precious_metal_price_price_per_troy_ounce_check",
            sql`((price_per_troy_ounce > (0)::numeric) AND (price_per_troy_ounce < 'Infinity'::numeric))`,
        ),
        check(
            "precious_metal_price_price_per_unit_check",
            sql`(jsonb_typeof(price_per_unit) = 'object'::text)`,
        ),
        check(
            "precious_metal_price_provider_check",
            sql`provider IN ('goldapi','stash_pro')`,
        ),
        check(
            "precious_metal_price_raw_response_check",
            sql`(jsonb_typeof(raw_response) = 'object'::text)`,
        ),
        check(
            "precious_metal_price_unit_check",
            sql`(unit = 'troy_ounce'::text)`,
        ),
    ],
);

export const precious_metal_requestInStash = stash.table.withRLS(
    "precious_metal_request",
    {
        id: uuid().defaultRandom().primaryKey(),
        provider: text().notNull().default("goldapi"),
        price_date: date().notNull(),
        metal: text().notNull(),
        currency: customType<{ data: string }>({
            dataType: () => "stash.wealth_currency",
        })().notNull(),
        started_at: timestamp({ mode: "string", withTimezone: true })
            .default(sql`now()`)
            .notNull(),
        completed_at: timestamp({ mode: "string", withTimezone: true }),
        status: text().default("pending").notNull(),
        error_code: text(),
    },
    (table) => [
        index("precious_metal_request_month").using(
            "btree",
            table.started_at.asc().nullsLast(),
        ),
        unique("precious_metal_request_provider_date_metal_key").on(
            table.provider,
            table.price_date,
            table.metal,
            table.currency,
        ),
        uniqueIndex("precious_metal_request_goldapi_daily")
            .on(table.price_date, table.metal)
            .where(sql`${table.provider}='goldapi'`),
        check(
            "precious_metal_request_provider_check",
            sql`${table.provider} IN ('goldapi','stash_pro')`,
        ),
        check(
            "precious_metal_request_error_code_check",
            sql`(length(error_code) <= 80)`,
        ),
        check(
            "precious_metal_request_metal_check",
            sql`(metal = ANY (ARRAY['XAU'::text, 'XAG'::text, 'XPT'::text]))`,
        ),
        check(
            "precious_metal_request_status_check",
            sql`(status = ANY (ARRAY['pending'::text, 'complete'::text, 'failed'::text]))`,
        ),
    ],
);

export const propertyInStash = stash.table.withRLS(
    "property",
    {
        id: text().default(sql`stash.generate_ulid(NULL::text)`).primaryKey(),
        user: text()
            .notNull()
            .references(() => userInStash.id, {
                onDelete: "cascade",
                onUpdate: "cascade",
            }),
        name: text(),
        loan1_linked_liability: text(),
        loan2_linked_liability: text(),
        loan3_linked_liability: text(),
        loan4_linked_liability: text(),
        purchase_value: real().notNull(),
        current_value: real().notNull(),
        move_in_date: date(),
        move_out_date: date(),
        is_primary_residence: boolean().default(true).notNull(),
        address_line_1: text(),
        address_line_2: text(),
        address_city: text(),
        address_state: text(),
        address_postcode: text(),
        au_realestate_property_id: text(),
        is_manage_value: boolean().default(true),
        country_code: text(),
        automatic_valuation: boolean().notNull().default(false),
        valuation_revision: integer().notNull().default(0),
        valuation_lease_token: uuid(),
        valuation_lease_expires_at: timestamp({
            mode: "string",
            withTimezone: true,
        }),
        valuation_last_checked_at: timestamp({
            mode: "string",
            withTimezone: true,
        }),
        valuation_next_check_at: timestamp({
            mode: "string",
            withTimezone: true,
        }),
        valuation_last_error_code: text(),
        valuation_estimate: jsonb(),
        valuation_manual_date: date(),
        modified_at: timestamp({ mode: "string", withTimezone: true }),
        created_at: timestamp({ mode: "string", withTimezone: true })
            .default(sql`now()`)
            .notNull(),
        deleted_at: timestamp({ mode: "string", withTimezone: true }),
        wealth_purchase_value: numeric({ precision: 18, scale: 2 }),
        wealth_current_value: numeric({ precision: 18, scale: 2 }),
        currency: text().default("AUD").notNull(),
        valuation_date: date(),
        cover_photo_path: text(),
    },
    (table) => [
        check(
            "property_country_code_check",
            sql`${table.country_code} IS NULL OR ${table.country_code} ~ '^[A-Z]{2}$'`,
        ),
        check(
            "property_automatic_valuation_link_check",
            sql`NOT ${table.automatic_valuation} OR (${table.country_code} = 'AU' AND nullif(btrim(${table.au_realestate_property_id}),'') IS NOT NULL AND ${table.country_code} IS NOT NULL)`,
        ),
        index("property_valuation_due_idx")
            .on(table.valuation_next_check_at, table.id)
            .where(
                sql`${table.automatic_valuation} AND ${table.country_code}='AU' AND ${table.deleted_at} IS NULL`,
            ),
        foreignKey({
            columns: [table.user, table.loan1_linked_liability],
            foreignColumns: [liabilityInStash.user, liabilityInStash.id],
            name: "property_loan1_linked_liability_fkey",
        })
            .onUpdate("cascade")
            .onDelete("set null"),
        foreignKey({
            columns: [table.user, table.loan2_linked_liability],
            foreignColumns: [liabilityInStash.user, liabilityInStash.id],
            name: "property_loan2_linked_liability_fkey",
        })
            .onUpdate("cascade")
            .onDelete("set null"),
        foreignKey({
            columns: [table.user, table.loan3_linked_liability],
            foreignColumns: [liabilityInStash.user, liabilityInStash.id],
            name: "property_loan3_linked_liability_fkey",
        })
            .onUpdate("cascade")
            .onDelete("set null"),
        foreignKey({
            columns: [table.user, table.loan4_linked_liability],
            foreignColumns: [liabilityInStash.user, liabilityInStash.id],
            name: "property_loan4_linked_liability_fkey",
        })
            .onUpdate("cascade")
            .onDelete("set null"),
        index("property_loan1_liability_idx").using(
            "btree",
            table.user.asc().nullsLast(),
            table.loan1_linked_liability.asc().nullsLast(),
        ),
        index("property_loan2_liability_idx").using(
            "btree",
            table.user.asc().nullsLast(),
            table.loan2_linked_liability.asc().nullsLast(),
        ),
        index("property_loan3_liability_idx").using(
            "btree",
            table.user.asc().nullsLast(),
            table.loan3_linked_liability.asc().nullsLast(),
        ),
        index("property_loan4_liability_idx").using(
            "btree",
            table.user.asc().nullsLast(),
            table.loan4_linked_liability.asc().nullsLast(),
        ),
        uniqueIndex("property_owner_id").using(
            "btree",
            table.user.asc().nullsLast(),
            table.id.asc().nullsLast(),
        ),
        index("property_wealth_owner")
            .using(
                "btree",
                table.user.asc().nullsLast(),
                table.id.asc().nullsLast(),
            )
            .where(sql`(deleted_at IS NULL)`),
        check(
            "property_cover_photo_path_format",
            sql`((cover_photo_path IS NULL) OR (cover_photo_path ~ '^[0-9a-f]{64}/[0-9a-f-]{36}\.webp$'::text))`,
        ),
        check(
            "property_id_ulid",
            sql`(id ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'::text)`,
        ),
        check(
            "property_wealth_values",
            sql`(((wealth_purchase_value IS NULL) OR ((wealth_purchase_value >= (0)::numeric) AND (wealth_purchase_value < 'Infinity'::numeric))) AND ((wealth_current_value IS NULL) OR ((wealth_current_value >= (0)::numeric) AND (wealth_current_value < 'Infinity'::numeric))) AND (currency ~ '^[A-Z]{3}$'::text))`,
        ),
    ],
);

/** The hosted valuation cooldown survives property edits and in-flight lease invalidation. */
export const property_valuation_cooldownInStash = stash.table.withRLS(
    "property_valuation_cooldown",
    {
        singleton: boolean().primaryKey().default(true),
        retry_at: timestamp({ mode: "string", withTimezone: true }).notNull(),
    },
    (table) => [
        check(
            "property_valuation_cooldown_singleton_check",
            sql`${table.singleton}`,
        ),
        pgPolicy("stash_server_access", {
            to: "stash_app",
            using: sql`true`,
            withCheck: sql`true`,
        }),
    ],
);

/** Applied property quotes and exact USD-base conversion evidence for valuation audit. */
export const property_valuation_observationInStash = stash.table.withRLS(
    "property_valuation_observation",
    {
        id: text().default(sql`stash.generate_ulid(NULL::text)`).primaryKey(),
        property_id: text()
            .notNull()
            .references(() => propertyInStash.id, { onDelete: "cascade" }),
        address_id: text().notNull(),
        source_date: date().notNull(),
        quote: jsonb().notNull(),
        checked_at: timestamp({ mode: "string", withTimezone: true }).notNull(),
        currency: text().notNull(),
        value: numeric({ precision: 18, scale: 2 }).notNull(),
        aud_rate: numeric(),
        target_rate: numeric(),
        fx_date: date(),
        asset_valuation_id: text()
            .notNull()
            .references(() => asset_valuationInStash.id),
    },
    (table) => [
        unique().on(table.property_id, table.address_id, table.source_date),
        check(
            "property_valuation_observation_value_check",
            sql`${table.value}>0 AND ${table.value}<=1000000000000`,
        ),
        pgPolicy("stash_server_access", {
            to: "stash_app",
            using: sql`true`,
            withCheck: sql`true`,
        }),
    ],
);

export const push_subscriptionInStash = stash.table.withRLS(
    "push_subscription",
    {
        id: text().default(sql`stash.generate_ulid(NULL::text)`).primaryKey(),
        user: text()
            .notNull()
            .references(() => userInStash.id, { onDelete: "cascade" }),
        endpoint_hash: text().notNull(),
        subscription: text().notNull(),
        label: text().notNull(),
        created_at: timestamp({ mode: "string", withTimezone: true })
            .default(sql`now()`)
            .notNull(),
        last_used_at: timestamp({ mode: "string", withTimezone: true }),
    },
    (table) => [
        uniqueIndex("push_subscription_owner_id").using(
            "btree",
            table.user.asc().nullsLast(),
            table.id.asc().nullsLast(),
        ),
        index("push_subscription_user_idx").using(
            "btree",
            table.user.asc().nullsLast(),
        ),
        unique("push_subscription_endpoint_hash_key").on(table.endpoint_hash),
        check(
            "push_subscription_id_ulid",
            sql`(id ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'::text)`,
        ),
        check(
            "push_subscription_label_check",
            sql`((length(label) >= 1) AND (length(label) <= 80))`,
        ),
    ],
);

export const recurring_decisionInStash = stash.table.withRLS(
    "recurring_decision",
    {
        user: text()
            .notNull()
            .references(() => userInStash.id, { onDelete: "cascade" }),
        group_key: text().notNull(),
        decision: text().notNull(),
        budget_id: text(),
        created_at: timestamp({ mode: "string", withTimezone: true })
            .default(sql`now()`)
            .notNull(),
        id: text().default(sql`stash.generate_ulid(NULL::text)`).primaryKey(),
    },
    (table) => [
        foreignKey({
            columns: [table.user, table.budget_id],
            foreignColumns: [budgetInStash.user, budgetInStash.id],
            name: "recurring_decision_budget_id_fkey",
        }).onDelete("set null"),
        index("recurring_decision_budget_idx").using(
            "btree",
            table.user.asc().nullsLast(),
            table.budget_id.asc().nullsLast(),
        ),
        unique("recurring_decision_user_group_key_key").on(
            table.user,
            table.group_key,
        ),
        check(
            "recurring_decision_decision_check",
            sql`(decision = ANY (ARRAY['accepted'::text, 'dismissed'::text]))`,
        ),
        check(
            "recurring_decision_group_key_check",
            sql`((length(group_key) >= 1) AND (length(group_key) <= 200))`,
        ),
        check(
            "recurring_decision_id_ulid",
            sql`(id ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'::text)`,
        ),
    ],
);

export const redbark_accountInStash = stash.table.withRLS(
    "redbark_account",
    {
        remote_id: text().notNull(),
        user: text()
            .notNull()
            .references(() => userInStash.id, {
                onDelete: "cascade",
                onUpdate: "cascade",
            }),
        remote_connection_id: text(),
        provider: text(),
        category: text(),
        name: text(),
        type: text(),
        account_number: text(),
        currency: text(),
        status: text(),
        institution_id: text(),
        institution_name: text(),
        institution_logo: text(),
        is_livemode: boolean(),
        last_updated_at: timestamp({ mode: "string", withTimezone: true }),
        created_at: timestamp({ mode: "string", withTimezone: true })
            .default(sql`now()`)
            .notNull(),
        user_redbark_id: text().notNull(),
        payload: jsonb(),
        observed_at: timestamp({ mode: "string", withTimezone: true }),
        changed_at: timestamp({ mode: "string", withTimezone: true }),
        deleted_at: timestamp({ mode: "string", withTimezone: true }),
        nickname: text(),
        id: text().default(sql`stash.generate_ulid(NULL::text)`).primaryKey(),
    },
    (table) => [
        foreignKey({
            columns: [
                table.user_redbark_id,
                table.provider,
                table.institution_id,
            ],
            foreignColumns: [
                redbark_institutionInStash.user_redbark_id,
                redbark_institutionInStash.provider,
                redbark_institutionInStash.id,
            ],
            name: "redbark_account_institution_fkey",
        }),
        foreignKey({
            columns: [table.user_redbark_id, table.user],
            foreignColumns: [user_redbarkInStash.id, user_redbarkInStash.user],
            name: "redbark_account_owner_fkey",
        }).onDelete("cascade"),
        index("redbark_account_institution_idx").using(
            "btree",
            table.user_redbark_id.asc().nullsLast(),
            table.provider.asc().nullsLast(),
            table.institution_id.asc().nullsLast(),
        ),
        uniqueIndex("redbark_account_owner_id").using(
            "btree",
            table.user.asc().nullsLast(),
            table.id.asc().nullsLast(),
        ),
        index("redbark_account_owner_idx").using(
            "btree",
            table.user_redbark_id.asc().nullsLast(),
            table.user.asc().nullsLast(),
        ),
        index("redbark_account_user_idx").using(
            "btree",
            table.user.asc().nullsLast(),
        ),
        unique("redbark_account_user_redbark_id_id_key").on(
            table.user_redbark_id,
            table.id,
        ),
        unique("redbark_account_user_redbark_id_remote_id_key").on(
            table.user_redbark_id,
            table.remote_id,
        ),
        check(
            "redbark_account_id_ulid",
            sql`(id ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'::text)`,
        ),
        check(
            "redbark_account_nickname_check",
            sql`((nickname IS NULL) OR ((nickname = btrim(nickname, '	

                  　﻿'::text)) AND (((length(nickname) + length(regexp_replace(nickname, '[^𐀀-􏿿]'::text, ''::text, 'g'::text))) >= 1) AND ((length(nickname) + length(regexp_replace(nickname, '[^𐀀-􏿿]'::text, ''::text, 'g'::text))) <= 80))))`,
        ),
    ],
);

export const redbark_account_detailsInStash = stash.table.withRLS(
    "redbark_account_details",
    {
        user_redbark_id: text()
            .notNull()
            .references(() => user_redbarkInStash.id, { onDelete: "cascade" }),
        account_id: text().notNull(),
        payload: jsonb().notNull(),
        product_name: text().generatedAlwaysAs(
            sql`(payload ->> 'product_name'::text)`,
        ),
        deposit_rate: text().generatedAlwaysAs(
            sql`(payload ->> 'deposit_rate'::text)`,
        ),
        lending_rate: text().generatedAlwaysAs(
            sql`(payload ->> 'lending_rate'::text)`,
        ),
        observed_at: timestamp({
            mode: "string",
            withTimezone: true,
        }).notNull(),
        changed_at: timestamp({ mode: "string", withTimezone: true }).notNull(),
        deleted_at: timestamp({ mode: "string", withTimezone: true }),
        id: text().default(sql`stash.generate_ulid(NULL::text)`).primaryKey(),
    },
    (table) => [
        foreignKey({
            columns: [table.user_redbark_id, table.account_id],
            foreignColumns: [
                redbark_accountInStash.user_redbark_id,
                redbark_accountInStash.id,
            ],
            name: "redbark_account_details_user_redbark_id_account_id_fkey",
        }).onDelete("cascade"),
        unique("redbark_account_details_user_redbark_id_account_id_key").on(
            table.user_redbark_id,
            table.account_id,
        ),
        check(
            "redbark_account_details_id_ulid",
            sql`(id ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'::text)`,
        ),
        check(
            "redbark_account_details_payload_check",
            sql`(jsonb_typeof(payload) = 'object'::text)`,
        ),
    ],
);

export const redbark_balanceInStash = stash.table.withRLS(
    "redbark_balance",
    {
        user_redbark_id: text()
            .notNull()
            .references(() => user_redbarkInStash.id, { onDelete: "cascade" }),
        account_id: text().notNull(),
        payload: jsonb().notNull(),
        current_amount: numeric().generatedAlwaysAs(
            sql`((payload #>> '{current,amount}'::text[]))::numeric`,
        ),
        available_amount: numeric().generatedAlwaysAs(
            sql`((payload #>> '{available,amount}'::text[]))::numeric`,
        ),
        currency: text().generatedAlwaysAs(sql`(payload ->> 'currency'::text)`),
        freshness: text().generatedAlwaysAs(
            sql`(payload ->> 'freshness'::text)`,
        ),
        observed_at: timestamp({
            mode: "string",
            withTimezone: true,
        }).notNull(),
        changed_at: timestamp({ mode: "string", withTimezone: true }).notNull(),
        deleted_at: timestamp({ mode: "string", withTimezone: true }),
        id: text().default(sql`stash.generate_ulid(NULL::text)`).primaryKey(),
    },
    (table) => [
        foreignKey({
            columns: [table.user_redbark_id, table.account_id],
            foreignColumns: [
                redbark_accountInStash.user_redbark_id,
                redbark_accountInStash.id,
            ],
            name: "redbark_balance_user_redbark_id_account_id_fkey",
        }).onDelete("cascade"),
        unique("redbark_balance_user_redbark_id_account_id_key").on(
            table.user_redbark_id,
            table.account_id,
        ),
        check(
            "redbark_balance_id_ulid",
            sql`(id ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'::text)`,
        ),
        check(
            "redbark_balance_payload_check",
            sql`(jsonb_typeof(payload) = 'object'::text)`,
        ),
    ],
);

/** A null parent identifies a group. Each owner's leaves share one name namespace. */
export const categoryInStash = stash.table.withRLS(
    "category",
    {
        id: text().default(sql`stash.generate_ulid(NULL::text)`).primaryKey(),
        user: text()
            .notNull()
            .references(() => userInStash.id, { onDelete: "cascade" }),
        parent_id: text(),
        name: text().notNull(),
        position: integer().notNull(),
        colour: text(),
        icon: text(),
        tabler_icon: text(),
        preset: text(),
        customised: boolean().default(false).notNull(),
    },
    (table) => [
        unique("category_user_id_key").on(table.user, table.id),
        unique("category_user_preset_key").on(table.user, table.preset),
        foreignKey({
            columns: [table.user, table.parent_id],
            foreignColumns: [table.user, table.id],
            name: "category_user_parent_id_fkey",
        }),
        uniqueIndex("category_owner_name").on(
            table.user,
            sql`(parent_id is null)`,
            sql`stash.category_key(name)`,
        ),
        index("category_children").on(
            table.user,
            table.parent_id,
            table.position,
        ),
        check(
            "category_name_check",
            sql`length(name) between 1 and 100 and btrim(name) <> ''`,
        ),
        check("category_position_check", sql`position >= 0`),
    ],
);

export const redbark_categoryInStash = stash.table.withRLS(
    "redbark_category",
    {
        stash_category_id: text().references(() => categoryInStash.id, {
            onDelete: "set null",
        }),
        user_redbark_id: text()
            .notNull()
            .references(() => user_redbarkInStash.id, { onDelete: "cascade" }),
        remote_id: text().notNull(),
        payload: jsonb().notNull(),
        name: text().generatedAlwaysAs(sql`(payload ->> 'name'::text)`),
        source_parent_id: text().generatedAlwaysAs(
            sql`(payload ->> 'parent'::text)`,
        ),
        parent_id: text(),
        icon: text().generatedAlwaysAs(sql`(payload ->> 'icon'::text)`),
        color: text().generatedAlwaysAs(sql`(payload ->> 'color'::text)`),
        position: integer().generatedAlwaysAs(
            sql`((payload ->> 'position'::text))::integer`,
        ),
        archived: boolean().generatedAlwaysAs(
            sql`((payload ->> 'archived'::text))::boolean`,
        ),
        observed_at: timestamp({
            mode: "string",
            withTimezone: true,
        }).notNull(),
        changed_at: timestamp({ mode: "string", withTimezone: true }).notNull(),
        deleted_at: timestamp({ mode: "string", withTimezone: true }),
        tabler_icon: text(),
        id: text().default(sql`stash.generate_ulid(NULL::text)`).primaryKey(),
    },
    (table) => [
        foreignKey({
            columns: [table.user_redbark_id, table.parent_id],
            foreignColumns: [table.user_redbark_id, table.id],
            name: "redbark_category_user_redbark_id_parent_id_fkey",
        }),
        index("redbark_category_stash_idx").on(table.stash_category_id),
        index("redbark_category_parent_idx").using(
            "btree",
            table.user_redbark_id.asc().nullsLast(),
            table.parent_id.asc().nullsLast(),
        ),
        index("redbark_category_source_parent_idx").using(
            "btree",
            table.user_redbark_id.asc().nullsLast(),
            table.source_parent_id.asc().nullsLast(),
        ),
        unique("redbark_category_user_redbark_id_id_key").on(
            table.user_redbark_id,
            table.id,
        ),
        unique("redbark_category_user_redbark_id_remote_id_key").on(
            table.user_redbark_id,
            table.remote_id,
        ),
        check(
            "redbark_category_id_ulid",
            sql`(id ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'::text)`,
        ),
        check(
            "redbark_category_payload_check",
            sql`(jsonb_typeof(payload) = 'object'::text)`,
        ),
    ],
);

export const redbark_consumer_cycleInStash = stash.table.withRLS(
    "redbark_consumer_cycle",
    {
        id: uuid().defaultRandom().primaryKey(),
        source_account_id: text().notNull(),
        scheduled_hour: timestamp({
            mode: "string",
            withTimezone: true,
        }).notNull(),
        started_at: timestamp({ mode: "string", withTimezone: true })
            .default(sql`now()`)
            .notNull(),
        finished_at: timestamp({ mode: "string", withTimezone: true }),
        status: text().default("running").notNull(),
    },
    (table) => [
        uniqueIndex("redbark_one_running_cycle")
            .using("btree", table.source_account_id.asc().nullsLast())
            .where(sql`(status = 'running'::text)`),
        unique(
            "redbark_consumer_cycle_source_account_id_scheduled_hour_key",
        ).on(table.source_account_id, table.scheduled_hour),
        check(
            "redbark_consumer_cycle_status_check",
            sql`(status = ANY (ARRAY['running'::text, 'succeeded'::text, 'partial'::text]))`,
        ),
    ],
);

export const redbark_consumer_leaseInStash = stash.table.withRLS(
    "redbark_consumer_lease",
    {
        id: boolean().default(true).primaryKey(),
        owner: uuid().notNull(),
        expires_at: timestamp({ mode: "string", withTimezone: true }).notNull(),
    },
    () => [check("redbark_consumer_lease_id_check", sql`id`)],
);

export const redbark_request_gateInStash = stash.table.withRLS(
    "redbark_request_gate",
    {
        credential_id: text().notNull(),
        operation: text().notNull(),
        scope_id: text().notNull().default(""),
        retry_at: timestamp({ mode: "string", withTimezone: true })
            .notNull()
            .defaultNow(),
        snapshot_pending: boolean().notNull().default(false),
        error_code: text(),
        request_id: text(),
    },
    (table) => [
        primaryKey({
            columns: [table.credential_id, table.operation, table.scope_id],
        }),
        check(
            "redbark_request_gate_snapshot_check",
            sql`NOT ${table.snapshot_pending} OR (${table.operation} = 'get_me' AND ${table.scope_id} = '')`,
        ),
        pgPolicy("stash_server_access", {
            to: "stash_app",
            using: sql`true`,
            withCheck: sql`true`,
        }),
    ],
);

export const redbark_consumer_taskInStash = stash.table.withRLS(
    "redbark_consumer_task",
    {
        id: uuid().defaultRandom().primaryKey(),
        cycle_id: uuid()
            .notNull()
            .references(() => redbark_consumer_cycleInStash.id, {
                onDelete: "cascade",
            }),
        job_key: text().notNull(),
        kind: text().notNull(),
        scope_id: text().default("").notNull(),
        spec: jsonb().notNull(),
        state: jsonb().default({}).notNull(),
        reconcile: boolean().default(false).notNull(),
        priority: integer().default(50).notNull(),
        status: text().default("pending").notNull(),
        available_at: timestamp({ mode: "string", withTimezone: true })
            .default(sql`now()`)
            .notNull(),
        revision: integer().default(0).notNull(),
        attempts: integer().default(0).notNull(),
        pages: integer().default(0).notNull(),
        rows_seen: bigint({ mode: "number" }).default(0).notNull(),
        error_code: text(),
        request_id: text(),
        updated_at: timestamp({ mode: "string", withTimezone: true })
            .default(sql`now()`)
            .notNull(),
    },
    (table) => [
        index("redbark_consumer_pending")
            .using(
                "btree",
                table.cycle_id.asc().nullsLast(),
                table.available_at.asc().nullsLast(),
                table.priority.asc().nullsLast(),
                table.id.asc().nullsLast(),
            )
            .where(sql`(status = 'pending'::text)`),
        index("redbark_consumer_scope").using(
            "btree",
            table.cycle_id.asc().nullsLast(),
            table.kind.asc().nullsLast(),
            table.scope_id.asc().nullsLast(),
        ),
        unique("redbark_consumer_task_cycle_id_job_key_key").on(
            table.cycle_id,
            table.job_key,
        ),
        check(
            "redbark_consumer_task_spec_check",
            sql`(jsonb_typeof(spec) = 'object'::text)`,
        ),
        check(
            "redbark_consumer_task_status_check",
            sql`(status = ANY (ARRAY['pending'::text, 'completed'::text, 'skipped'::text, 'failed'::text]))`,
        ),
    ],
);

export const redbark_holdingInStash = stash.table.withRLS(
    "redbark_holding",
    {
        user_redbark_id: text()
            .notNull()
            .references(() => user_redbarkInStash.id, { onDelete: "cascade" }),
        account_id: text().notNull(),
        remote_id: text().notNull(),
        payload: jsonb().notNull(),
        remote_instrument_id: text().generatedAlwaysAs(
            sql`(payload ->> 'instrument_id'::text)`,
        ),
        symbol: text().generatedAlwaysAs(sql`(payload ->> 'symbol'::text)`),
        name: text().generatedAlwaysAs(sql`(payload ->> 'name'::text)`),
        currency: text().generatedAlwaysAs(sql`(payload ->> 'currency'::text)`),
        quantity: numeric().generatedAlwaysAs(
            sql`((payload ->> 'quantity'::text))::numeric`,
        ),
        observed_at: timestamp({
            mode: "string",
            withTimezone: true,
        }).notNull(),
        changed_at: timestamp({ mode: "string", withTimezone: true }).notNull(),
        deleted_at: timestamp({ mode: "string", withTimezone: true }),
        id: text().default(sql`stash.generate_ulid(NULL::text)`).primaryKey(),
    },
    (table) => [
        foreignKey({
            columns: [table.user_redbark_id, table.account_id],
            foreignColumns: [
                redbark_accountInStash.user_redbark_id,
                redbark_accountInStash.id,
            ],
            name: "redbark_holding_user_redbark_id_account_id_fkey",
        }).onDelete("cascade"),
        unique("redbark_holding_user_redbark_id_account_id_remote_id_key").on(
            table.user_redbark_id,
            table.account_id,
            table.remote_id,
        ),
        check(
            "redbark_holding_id_ulid",
            sql`(id ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'::text)`,
        ),
        check(
            "redbark_holding_payload_check",
            sql`(jsonb_typeof(payload) = 'object'::text)`,
        ),
    ],
);

export const redbark_institutionInStash = stash.table.withRLS(
    "redbark_institution",
    {
        user_redbark_id: text()
            .notNull()
            .references(() => user_redbarkInStash.id, { onDelete: "cascade" }),
        provider: text().notNull(),
        remote_id: text().notNull(),
        payload: jsonb().notNull(),
        name: text().generatedAlwaysAs(sql`(payload ->> 'name'::text)`),
        logo: text().generatedAlwaysAs(sql`(payload ->> 'logo'::text)`),
        country: text().generatedAlwaysAs(sql`(payload ->> 'country'::text)`),
        type: text().generatedAlwaysAs(sql`(payload ->> 'type'::text)`),
        available: boolean().generatedAlwaysAs(
            sql`((payload ->> 'available'::text))::boolean`,
        ),
        directory_observed_at: timestamp({
            mode: "string",
            withTimezone: true,
        }),
        observed_at: timestamp({
            mode: "string",
            withTimezone: true,
        }).notNull(),
        changed_at: timestamp({ mode: "string", withTimezone: true }).notNull(),
        deleted_at: timestamp({ mode: "string", withTimezone: true }),
        id: text().default(sql`stash.generate_ulid(NULL::text)`).primaryKey(),
    },
    (table) => [
        unique("redbark_institution_user_redbark_id_provider_id_key").on(
            table.user_redbark_id,
            table.provider,
            table.id,
        ),
        unique("redbark_institution_user_redbark_id_provider_remote_id_key").on(
            table.user_redbark_id,
            table.provider,
            table.remote_id,
        ),
        check(
            "redbark_institution_id_ulid",
            sql`(id ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'::text)`,
        ),
        check(
            "redbark_institution_payload_check",
            sql`(jsonb_typeof(payload) = 'object'::text)`,
        ),
    ],
);

export const redbark_resourceInStash = stash.table.withRLS(
    "redbark_resource",
    {
        source_account_id: text().notNull(),
        kind: text().notNull(),
        scope_id: text().default("").notNull(),
        resource_id: text().notNull(),
        payload: jsonb().notNull(),
        seen_cycle: uuid().notNull(),
        observed_at: timestamp({ mode: "string", withTimezone: true })
            .default(sql`now()`)
            .notNull(),
        changed_at: timestamp({ mode: "string", withTimezone: true })
            .default(sql`now()`)
            .notNull(),
        deleted_at: timestamp({ mode: "string", withTimezone: true }),
    },
    (table) => [
        primaryKey({
            columns: [
                table.source_account_id,
                table.kind,
                table.scope_id,
                table.resource_id,
            ],
            name: "redbark_resource_pkey",
        }),
        index("redbark_resource_active_scope")
            .using(
                "btree",
                table.source_account_id.asc().nullsLast(),
                table.kind.asc().nullsLast(),
                table.scope_id.asc().nullsLast(),
                table.resource_id.asc().nullsLast(),
            )
            .where(sql`(deleted_at IS NULL)`),
        index("redbark_resource_transaction_date")
            .using(
                "btree",
                table.source_account_id.asc().nullsLast(),
                table.scope_id.asc().nullsLast(),
                sql`(payload ->> 'date'::text)`,
                table.resource_id.asc().nullsLast(),
            )
            .where(
                sql`((kind = 'transaction'::text) AND (deleted_at IS NULL))`,
            ),
        check(
            "redbark_cache_resource_payload_check",
            sql`(jsonb_typeof(payload) = 'object'::text)`,
        ),
    ],
);

export const redbark_tradeInStash = stash.table.withRLS(
    "redbark_trade",
    {
        user_redbark_id: text()
            .notNull()
            .references(() => user_redbarkInStash.id, { onDelete: "cascade" }),
        account_id: text().notNull(),
        remote_id: text().notNull(),
        payload: jsonb().notNull(),
        symbol: text().generatedAlwaysAs(sql`(payload ->> 'symbol'::text)`),
        type: text().generatedAlwaysAs(sql`(payload ->> 'type'::text)`),
        currency: text().generatedAlwaysAs(sql`(payload ->> 'currency'::text)`),
        quantity: numeric().generatedAlwaysAs(
            sql`((payload ->> 'quantity'::text))::numeric`,
        ),
        trade_date: text().generatedAlwaysAs(
            sql`(payload ->> 'trade_date'::text)`,
        ),
        settlement_date: text().generatedAlwaysAs(
            sql`(payload ->> 'settlement_date'::text)`,
        ),
        observed_at: timestamp({
            mode: "string",
            withTimezone: true,
        }).notNull(),
        changed_at: timestamp({ mode: "string", withTimezone: true }).notNull(),
        deleted_at: timestamp({ mode: "string", withTimezone: true }),
        id: text().default(sql`stash.generate_ulid(NULL::text)`).primaryKey(),
    },
    (table) => [
        foreignKey({
            columns: [table.user_redbark_id, table.account_id],
            foreignColumns: [
                redbark_accountInStash.user_redbark_id,
                redbark_accountInStash.id,
            ],
            name: "redbark_trade_user_redbark_id_account_id_fkey",
        }).onDelete("cascade"),
        index("redbark_trade_date_idx")
            .using(
                "btree",
                table.user_redbark_id.asc().nullsLast(),
                table.account_id.asc().nullsLast(),
                table.trade_date.desc().nullsFirst(),
                table.id.asc().nullsLast(),
            )
            .where(sql`(deleted_at IS NULL)`),
        unique("redbark_trade_user_redbark_id_account_id_remote_id_key").on(
            table.user_redbark_id,
            table.account_id,
            table.remote_id,
        ),
        check(
            "redbark_trade_id_ulid",
            sql`(id ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'::text)`,
        ),
        check(
            "redbark_trade_payload_check",
            sql`(jsonb_typeof(payload) = 'object'::text)`,
        ),
    ],
);

export const merchant_local_identityInStash = stash.table.withRLS(
    "merchant_local_identity",
    {
        owner_id: text()
            .notNull()
            .references(() => userInStash.id, { onDelete: "cascade" }),
        merchant_id: text()
            .primaryKey()
            .references(() => merchantInStash.id, { onDelete: "cascade" }),
        hosted_id: text(),
    },
    (table) => [
        unique().on(table.owner_id, table.hosted_id),
        unique().on(table.owner_id, table.merchant_id),
        check(
            "merchant_local_identity_hosted_id_check",
            sql`length(hosted_id) BETWEEN 1 AND 128`,
        ),
        pgPolicy("merchant_local_identity_app", {
            for: "all",
            to: "stash_app",
            using: sql`true`,
            withCheck: sql`true`,
        }),
    ],
);

export const merchant_correctionInStash = stash.table.withRLS(
    "merchant_correction",
    {
        id: uuid().defaultRandom().primaryKey(),
        owner_id: text().notNull(),
        request_id: uuid().notNull(),
        merchant_id: text().notNull(),
        connection_id: text().notNull(),
        account_id: text().notNull(),
        transaction_id: text().notNull(),
        previous_correction_id: uuid(),
        descriptor_key: text(),
        raw_name_key: text(),
        currency: text(),
        direction: smallint(),
        needs_backfill: boolean().default(false).notNull(),
        similar_count: integer().default(0).notNull(),
        undone_at: timestamp({ mode: "string", withTimezone: true }),
        created_at: timestamp({ mode: "string", withTimezone: true })
            .defaultNow()
            .notNull(),
    },
    (table) => [
        unique().on(table.owner_id, table.request_id),
        foreignKey({
            columns: [table.previous_correction_id],
            foreignColumns: [table.id],
            name: "merchant_correction_previous_correction_id_fkey",
        }).onDelete("set null"),
        foreignKey({
            columns: [table.owner_id, table.merchant_id],
            foreignColumns: [
                merchant_local_identityInStash.owner_id,
                merchant_local_identityInStash.merchant_id,
            ],
            name: "merchant_correction_owner_id_merchant_id_fkey",
        }).onDelete("cascade"),
        uniqueIndex("merchant_correction_active_pattern_idx")
            .on(
                table.connection_id,
                table.account_id,
                table.descriptor_key,
                table.currency,
                table.direction,
            )
            .where(sql`undone_at IS NULL AND descriptor_key IS NOT NULL`),
        index("merchant_correction_backfill_idx")
            .on(table.created_at, table.id)
            .where(sql`needs_backfill AND undone_at IS NULL`),
        check(
            "merchant_correction_similar_count_check",
            sql`similar_count >= 0`,
        ),
        check(
            "merchant_correction_check",
            sql`descriptor_key IS NULL OR (
            length(descriptor_key) BETWEEN 4 AND 512 AND currency IS NOT NULL AND currency ~ '^[A-Z]{3}$'
            AND direction IS NOT NULL AND direction IN (-1, 1)
        )`,
        ),
        pgPolicy("merchant_correction_app", {
            for: "all",
            to: "stash_app",
            using: sql`true`,
            withCheck: sql`true`,
        }),
    ],
);

export const redbark_transactionInStash = stash.table.withRLS(
    "redbark_transaction",
    {
        user_redbark_id: text()
            .notNull()
            .references(() => user_redbarkInStash.id, { onDelete: "cascade" }),
        account_id: text().notNull(),
        remote_id: text().notNull(),
        payload: jsonb().notNull(),
        category_id: text(),
        source_category_id: text().generatedAlwaysAs(
            sql`(payload ->> 'category'::text)`,
        ),
        date: text().generatedAlwaysAs(sql`(payload ->> 'date'::text)`),
        status: text().generatedAlwaysAs(sql`(payload ->> 'status'::text)`),
        description: text().generatedAlwaysAs(
            sql`(payload ->> 'description'::text)`,
        ),
        amount: numeric().generatedAlwaysAs(
            sql`((payload #>> '{amount,amount}'::text[]))::numeric`,
        ),
        currency: text().generatedAlwaysAs(
            sql`(payload #>> '{amount,currency}'::text[])`,
        ),
        observed_at: timestamp({
            mode: "string",
            withTimezone: true,
        }).notNull(),
        changed_at: timestamp({ mode: "string", withTimezone: true }).notNull(),
        deleted_at: timestamp({ mode: "string", withTimezone: true }),
        merchant_name: text().generatedAlwaysAs(
            sql`(payload ->> 'merchant_name'::text)`,
        ),
        merchant_category_code: text().generatedAlwaysAs(
            sql`(payload ->> 'merchant_category_code'::text)`,
        ),
        reference: text().generatedAlwaysAs(
            sql`(payload ->> 'reference'::text)`,
        ),
        extended_description: text().generatedAlwaysAs(
            sql`(payload ->> 'extended_description'::text)`,
        ),
        merchant_id: text().references(() => merchantInStash.id),
        merchant_rule_id: text(),
        merchant_rule_version: text(),
        merchant_correction_id: uuid().references(
            () => merchant_correctionInStash.id,
            { onDelete: "set null" },
        ),
        merchant_correction_manual: boolean().default(false).notNull(),
        id: text().default(sql`stash.generate_ulid(NULL::text)`).primaryKey(),
        duplicate_of_id: text(),
    },
    (table) => [
        index("redbark_transaction_correction_idx")
            .on(table.merchant_correction_id)
            .where(sql`merchant_correction_id IS NOT NULL`),
        index("redbark_transaction_correction_descriptor_idx")
            .on(
                table.user_redbark_id,
                table.account_id,
                sql`stash.merchant_correction_label(description)`,
                sql`upper(currency)`,
                sql`sign(amount)`,
            )
            .where(sql`deleted_at IS NULL AND duplicate_of_id IS NULL AND merchant_correction_id IS NULL
            AND length(stash.merchant_correction_label(description)) BETWEEN 4 AND 512`),
        foreignKey({
            columns: [table.user_redbark_id, table.duplicate_of_id],
            foreignColumns: [table.user_redbark_id, table.id],
            name: "redbark_transaction_duplicate_owner_fk",
        }),
        unique("redbark_transaction_owner_id").on(
            table.user_redbark_id,
            table.id,
        ),
        index("redbark_transaction_remote_identity").on(
            table.user_redbark_id,
            table.remote_id,
        ),
        index("redbark_transaction_duplicate_target")
            .on(table.user_redbark_id, table.duplicate_of_id)
            .where(sql`duplicate_of_id IS NOT NULL`),
        check(
            "redbark_transaction_duplicate_hidden",
            sql`duplicate_of_id IS NULL OR (duplicate_of_id <> id AND deleted_at IS NOT NULL)`,
        ),
        foreignKey({
            columns: [table.user_redbark_id, table.duplicate_of_id],
            foreignColumns: [table.user_redbark_id, table.id],
            name: "redbark_transaction_duplicate_owner_fk",
        }),
        unique("redbark_transaction_owner_id").on(
            table.user_redbark_id,
            table.id,
        ),
        index("redbark_transaction_remote_identity").on(
            table.user_redbark_id,
            table.remote_id,
        ),
        index("redbark_transaction_duplicate_target")
            .on(table.user_redbark_id, table.duplicate_of_id)
            .where(sql`duplicate_of_id IS NOT NULL`),
        check(
            "redbark_transaction_duplicate_hidden",
            sql`duplicate_of_id IS NULL OR (duplicate_of_id <> id AND deleted_at IS NOT NULL)`,
        ),
        foreignKey({
            columns: [table.user_redbark_id, table.account_id],
            foreignColumns: [
                redbark_accountInStash.user_redbark_id,
                redbark_accountInStash.id,
            ],
            name: "redbark_transaction_user_redbark_id_account_id_fkey",
        }).onDelete("cascade"),
        foreignKey({
            columns: [table.user_redbark_id, table.category_id],
            foreignColumns: [
                redbark_categoryInStash.user_redbark_id,
                redbark_categoryInStash.id,
            ],
            name: "redbark_transaction_user_redbark_id_category_id_fkey",
        }),
        index("redbark_transaction_active_merchant_rules_idx")
            .using(
                "btree",
                table.merchant_id.asc().nullsLast(),
                table.merchant_rule_version.asc().nullsLast(),
            )
            .where(sql`(deleted_at IS NULL)`),
        index("redbark_transaction_bill_matching")
            .using(
                "btree",
                table.user_redbark_id.asc().nullsLast(),
                table.date.asc().nullsLast(),
                table.account_id.asc().nullsLast(),
                table.id.asc().nullsLast(),
            )
            .where(sql`((deleted_at IS NULL) AND (amount < (0)::numeric))`),
        index("redbark_transaction_category_idx").using(
            "btree",
            table.user_redbark_id.asc().nullsLast(),
            table.category_id.asc().nullsLast(),
        ),
        index("redbark_transaction_date_idx")
            .using(
                "btree",
                table.user_redbark_id.asc().nullsLast(),
                table.account_id.asc().nullsLast(),
                table.date.desc().nullsFirst(),
                table.id.asc().nullsLast(),
            )
            .where(sql`(deleted_at IS NULL)`),
        index("redbark_transaction_income")
            .using(
                "btree",
                table.user_redbark_id.asc().nullsLast(),
                table.date.asc().nullsLast(),
                table.account_id.asc().nullsLast(),
                table.remote_id.asc().nullsLast(),
            )
            .where(
                sql`((deleted_at IS NULL) AND (status = 'posted'::text) AND (amount > (0)::numeric))`,
            ),
        index("redbark_transaction_merchant").using(
            "btree",
            table.merchant_id.asc().nullsLast(),
            table.user_redbark_id.asc().nullsLast(),
        ),
        index("redbark_transaction_rule_version_idx")
            .using(
                "btree",
                table.merchant_rule_version.asc().nullsFirst(),
                table.user_redbark_id.asc().nullsLast(),
                table.account_id.asc().nullsLast(),
                table.id.asc().nullsLast(),
            )
            .where(sql`deleted_at IS NULL AND merchant_correction_id IS NULL`),
        uniqueIndex("redbark_transaction_scope_id").using(
            "btree",
            table.user_redbark_id.asc().nullsLast(),
            table.account_id.asc().nullsLast(),
            table.id.asc().nullsLast(),
        ),
        index("redbark_transaction_source_category_idx").using(
            "btree",
            table.user_redbark_id.asc().nullsLast(),
            table.source_category_id.asc().nullsLast(),
        ),
        unique(
            "redbark_transaction_user_redbark_id_account_id_remote_id_key",
        ).on(table.user_redbark_id, table.account_id, table.remote_id),
        check(
            "merchant_rule_provenance",
            sql`((merchant_rule_id IS NULL) OR (merchant_rule_version IS NOT NULL))`,
        ),
        check(
            "redbark_transaction_id_ulid",
            sql`(id ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'::text)`,
        ),
        check(
            "redbark_transaction_merchant_rule_id_check",
            sql`((merchant_rule_id ~ '^[a-z0-9]+(-[a-z0-9]+)*$'::text) AND (length(merchant_rule_id) <= 100))`,
        ),
        check(
            "redbark_transaction_merchant_rule_version_check",
            sql`(merchant_rule_version ~ '^[a-f0-9]{64}$'::text)`,
        ),
        check(
            "redbark_transaction_payload_check",
            sql`(jsonb_typeof(payload) = 'object'::text)`,
        ),
    ],
);

export const rental_incomeInStash = stash.table.withRLS(
    "rental_income",
    {
        id: text().default(sql`stash.generate_ulid(NULL::text)`).primaryKey(),
        user: text()
            .notNull()
            .references(() => userInStash.id, { onDelete: "cascade" }),
        name: text().notNull(),
        property_id: text().notNull(),
        amount: customType<{ data: string }>({
            dataType: () => "stash.wealth_money",
        })().notNull(),
        currency: customType<{ data: string }>({
            dataType: () => "stash.wealth_currency",
        })().notNull(),
        frequency: customType<{ data: string }>({
            dataType: () => "stash.wealth_frequency",
        })().notNull(),
        start_date: date().notNull(),
        end_date: date(),
        next_due: date().notNull(),
        linked_account: text(),
        deleted_at: timestamp({ mode: "string", withTimezone: true }),
        created_at: timestamp({ mode: "string", withTimezone: true })
            .default(sql`now()`)
            .notNull(),
        payment_provider: text(),
        payment_start_date: date(),
    },
    (table) => [
        foreignKey({
            columns: [table.user, table.linked_account],
            foreignColumns: [
                redbark_accountInStash.user,
                redbark_accountInStash.id,
            ],
            name: "rental_income_linked_account_fkey",
        }),
        foreignKey({
            columns: [table.user, table.property_id],
            foreignColumns: [propertyInStash.user, propertyInStash.id],
            name: "rental_income_property_id_fkey",
        }),
        index("rental_income_account_idx").using(
            "btree",
            table.user.asc().nullsLast(),
            table.linked_account.asc().nullsLast(),
        ),
        index("rental_income_owner").using(
            "btree",
            table.user.asc().nullsLast(),
            table.id.asc().nullsLast(),
        ),
        index("rental_income_property_idx").using(
            "btree",
            table.user.asc().nullsLast(),
            table.property_id.asc().nullsLast(),
        ),
        check(
            "rental_income_check",
            sql`((end_date IS NULL) OR (end_date >= start_date))`,
        ),
        check(
            "rental_income_check1",
            sql`((next_due >= start_date) AND ((end_date IS NULL) OR (next_due <= end_date)))`,
        ),
        check(
            "rental_income_id_ulid",
            sql`(id ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'::text)`,
        ),
        check(
            "rental_income_name_check",
            sql`((length(name) >= 1) AND (length(name) <= 160))`,
        ),
        check(
            "rental_income_payment_provider_check",
            sql`(payment_provider = ANY (ARRAY['bank'::text, 'stripe'::text]))`,
        ),
        check(
            "rental_income_payment_window_check",
            sql`((payment_start_date IS NULL) OR (payment_start_date <= next_due))`,
        ),
    ],
);

export const sessionInStash = stash.table.withRLS(
    "session",
    {
        sessionToken: text().primaryKey(),
        userId: text()
            .notNull()
            .references(() => userInStash.id, {
                onDelete: "cascade",
                onUpdate: "cascade",
            }),
        expires: timestamp({ mode: "string", precision: 3 }).notNull(),
        createdAt: timestamp({ mode: "string", precision: 3 })
            .default(sql`CURRENT_TIMESTAMP`)
            .notNull(),
        updatedAt: timestamp({ mode: "string", precision: 3 })
            .default(sql`CURRENT_TIMESTAMP`)
            .notNull(),
    },
    (table) => [
        index("Session_expires_idx").using(
            "btree",
            table.expires.asc().nullsLast(),
        ),
        index("Session_userId_idx").using(
            "btree",
            table.userId.asc().nullsLast(),
        ),
    ],
);

export const stripe_attemptInStash = stash.table.withRLS(
    "stripe_attempt",
    {
        id: uuid().defaultRandom().primaryKey(),
        user: text()
            .notNull()
            .references(() => userInStash.id, { onDelete: "cascade" }),
        kind: text().notNull(),
        created_at: timestamp({ mode: "string", withTimezone: true })
            .default(sql`now()`)
            .notNull(),
    },
    (table) => [
        index("stripe_attempt_owner").using(
            "btree",
            table.user.asc().nullsLast(),
            table.kind.asc().nullsLast(),
            table.created_at.desc().nullsFirst(),
        ),
        check(
            "stripe_attempt_kind_check",
            sql`(kind = ANY (ARRAY['authorize'::text, 'sync'::text]))`,
        ),
    ],
);

export const stripe_connectionInStash = stash.table.withRLS(
    "stripe_connection",
    {
        id: text().default(sql`stash.generate_ulid(NULL::text)`).primaryKey(),
        user: text()
            .notNull()
            .references(() => userInStash.id, { onDelete: "cascade" }),
        remote_id: text().notNull(),
        name: text().notNull(),
        livemode: boolean().notNull(),
        disabled_at: timestamp({ mode: "string", withTimezone: true }),
        last_success_at: timestamp({ mode: "string", withTimezone: true }),
        last_error_code: text(),
        failure_count: integer().default(0).notNull(),
        next_sync_at: timestamp({ mode: "string", withTimezone: true })
            .default(sql`now()`)
            .notNull(),
        lease_token: uuid(),
        lease_until: timestamp({ mode: "string", withTimezone: true }),
        sync_cursor: text(),
        sync_from: bigint({ mode: "number" }).default(0).notNull(),
        sync_until: bigint({ mode: "number" }),
    },
    (table) => [
        index("stripe_connection_due")
            .using("btree", table.next_sync_at.asc().nullsLast())
            .where(sql`(disabled_at IS NULL)`),
        unique("stripe_connection_user_account_id_livemode_key").on(
            table.user,
            table.remote_id,
            table.livemode,
        ),
        unique("stripe_connection_user_id_key").on(table.user, table.id),
        check(
            "stripe_connection_account_id_check",
            sql`(remote_id ~ '^acct_[A-Za-z0-9]+$'::text)`,
        ),
        check("stripe_connection_check", sql`(sync_until >= sync_from)`),
        check(
            "stripe_connection_check1",
            sql`((lease_token IS NULL) = (lease_until IS NULL))`,
        ),
        check(
            "stripe_connection_failure_count_check",
            sql`(failure_count >= 0)`,
        ),
        check(
            "stripe_connection_id_ulid",
            sql`(id ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'::text)`,
        ),
        check(
            "stripe_connection_name_check",
            sql`((length(name) >= 1) AND (length(name) <= 160))`,
        ),
        check("stripe_connection_sync_from_check", sql`(sync_from >= 0)`),
    ],
);

export const stripe_transactionInStash = stash.table.withRLS(
    "stripe_transaction",
    {
        connection_id: text().notNull(),
        user: text()
            .notNull()
            .references(() => userInStash.id, { onDelete: "cascade" }),
        remote_id: text().notNull(),
        date: timestamp({ mode: "string", withTimezone: true }).notNull(),
        amount: bigint({ mode: "number" }).notNull(),
        fee: bigint({ mode: "number" }).notNull(),
        net: bigint({ mode: "number" }).notNull(),
        currency: customType<{ data: string }>({
            dataType: () => "stash.wealth_currency",
        })().notNull(),
        status: text().notNull(),
        type: text().notNull(),
        reporting_category: text().notNull(),
        source_id: text(),
        customer_id: text(),
        description: text().notNull(),
        metadata: jsonb().default({}).notNull(),
        observed_at: timestamp({ mode: "string", withTimezone: true })
            .default(sql`now()`)
            .notNull(),
        id: text().default(sql`stash.generate_ulid(NULL::text)`).primaryKey(),
        related_source_id: text(),
    },
    (table) => [
        foreignKey({
            columns: [table.user, table.connection_id],
            foreignColumns: [
                stripe_connectionInStash.user,
                stripe_connectionInStash.id,
            ],
            name: "stripe_transaction_user_connection_id_fkey",
        }).onDelete("cascade"),
        index("stripe_transaction_income").using(
            "btree",
            table.user.asc().nullsLast(),
            table.date.desc().nullsFirst(),
            table.connection_id.asc().nullsLast(),
            table.remote_id.asc().nullsLast(),
        ),
        index("stripe_transaction_owner_connection_idx").using(
            "btree",
            table.user.asc().nullsLast(),
            table.connection_id.asc().nullsLast(),
        ),
        index("stripe_transaction_pending")
            .using(
                "btree",
                table.user.asc().nullsLast(),
                table.connection_id.asc().nullsLast(),
                table.observed_at.asc().nullsLast(),
            )
            .where(sql`(status = 'pending'::text)`),
        index("stripe_transaction_source_idx")
            .using(
                "btree",
                table.user.asc().nullsLast(),
                table.connection_id.asc().nullsLast(),
                table.source_id.asc().nullsLast(),
            )
            .where(sql`(source_id IS NOT NULL)`),
        unique("stripe_transaction_connection_id_remote_id_key").on(
            table.connection_id,
            table.remote_id,
        ),
        check(
            "stripe_transaction_amount_check",
            sql`(abs((amount)::numeric) <= ('9007199254740991'::bigint)::numeric)`,
        ),
        check(
            "stripe_transaction_check",
            sql`((abs((net)::numeric) <= ('9007199254740991'::bigint)::numeric) AND ((net)::numeric = ((amount)::numeric - (fee)::numeric)))`,
        ),
        check(
            "stripe_transaction_customer_id_check",
            sql`(length(customer_id) <= 255)`,
        ),
        check("stripe_transaction_date_check", sql`isfinite(date)`),
        check(
            "stripe_transaction_description_check",
            sql`(length(description) <= 4000)`,
        ),
        check(
            "stripe_transaction_fee_check",
            sql`(abs((fee)::numeric) <= ('9007199254740991'::bigint)::numeric)`,
        ),
        check(
            "stripe_transaction_id_check",
            sql`((length(remote_id) >= 1) AND (length(remote_id) <= 255))`,
        ),
        check(
            "stripe_transaction_id_ulid",
            sql`(id ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'::text)`,
        ),
        check(
            "stripe_transaction_metadata_check",
            sql`((jsonb_typeof(metadata) = 'object'::text) AND (octet_length((metadata)::text) <= 200000))`,
        ),
        check(
            "stripe_transaction_reporting_category_check",
            sql`(length(reporting_category) <= 100)`,
        ),
        check(
            "stripe_transaction_source_id_check",
            sql`(length(source_id) <= 255)`,
        ),
        check(
            "stripe_transaction_status_check",
            sql`(status = ANY (ARRAY['available'::text, 'pending'::text]))`,
        ),
        check(
            "stripe_transaction_type_check",
            sql`((length(type) >= 1) AND (length(type) <= 100))`,
        ),
    ],
);

export const super_accountInStash = stash.table.withRLS(
    "super_account",
    {
        id: text().default(sql`stash.generate_ulid(NULL::text)`).primaryKey(),
        user: text()
            .notNull()
            .references(() => userInStash.id, { onDelete: "cascade" }),
        name: text().notNull(),
        currency: customType<{ data: string }>({
            dataType: () => "stash.wealth_currency",
        })()
            .default("'AUD'")
            .notNull(),
        balance: customType<{ data: string }>({
            dataType: () => "stash.wealth_money",
        })().notNull(),
        balance_date: date().notNull(),
        created_at: timestamp({ mode: "string", withTimezone: true })
            .default(sql`now()`)
            .notNull(),
    },
    (table) => [
        unique("super_account_user_id_key").on(table.user, table.id),
        check(
            "super_account_id_ulid",
            sql`(id ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'::text)`,
        ),
        check(
            "super_account_name_check",
            sql`((length(name) >= 1) AND (length(name) <= 160))`,
        ),
    ],
);

export const super_contributionInStash = stash.table.withRLS(
    "super_contribution",
    {
        id: text().default(sql`stash.generate_ulid(NULL::text)`).primaryKey(),
        user: text()
            .notNull()
            .references(() => userInStash.id, { onDelete: "cascade" }),
        account_id: text().notNull(),
        type: text().notNull(),
        amount: customType<{ data: string }>({
            dataType: () => "stash.wealth_money",
        })().notNull(),
        tax: customType<{ data: string }>({
            dataType: () => "stash.wealth_money",
        })().notNull(),
        date: date().notNull(),
        created_at: timestamp({ mode: "string", withTimezone: true })
            .default(sql`now()`)
            .notNull(),
    },
    (table) => [
        foreignKey({
            columns: [table.user, table.account_id],
            foreignColumns: [
                super_accountInStash.user,
                super_accountInStash.id,
            ],
            name: "super_contribution_user_account_id_fkey",
        }),
        index("super_contribution_chronology").using(
            "btree",
            table.user.asc().nullsLast(),
            table.account_id.asc().nullsLast(),
            table.date.desc().nullsFirst(),
        ),
        index("super_contribution_owner").using(
            "btree",
            table.user.asc().nullsLast(),
            table.id.asc().nullsLast(),
        ),
        check(
            "super_contribution_check",
            sql`((tax)::numeric <= (amount)::numeric)`,
        ),
        check(
            "super_contribution_id_ulid",
            sql`(id ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'::text)`,
        ),
        check(
            "super_contribution_type_check",
            sql`(type = ANY (ARRAY['employer'::text, 'salary-sacrifice'::text, 'personal'::text]))`,
        ),
    ],
);

export const tradeInStash = stash.table.withRLS(
    "trade",
    {
        id: text().default(sql`stash.generate_ulid(NULL::text)`).primaryKey(),
        user: text()
            .notNull()
            .references(() => userInStash.id, { onDelete: "cascade" }),
        holding_id: text().notNull(),
        side: text().notNull(),
        units: customType<{ data: string }>({
            dataType: () => "stash.wealth_precision",
        })().notNull(),
        price: customType<{ data: string }>({
            dataType: () => "stash.wealth_precision",
        })().notNull(),
        fees: customType<{ data: string }>({
            dataType: () => "stash.wealth_money",
        })().notNull(),
        date: date().notNull(),
        created_at: timestamp({ mode: "string", withTimezone: true })
            .default(sql`now()`)
            .notNull(),
    },
    (table) => [
        foreignKey({
            columns: [table.user, table.holding_id],
            foreignColumns: [holdingInStash.user, holdingInStash.id],
            name: "trade_user_holding_id_fkey",
        }),
        index("trade_chronology").using(
            "btree",
            table.user.asc().nullsLast(),
            table.holding_id.asc().nullsLast(),
            table.date.desc().nullsFirst(),
        ),
        index("trade_owner").using(
            "btree",
            table.user.asc().nullsLast(),
            table.id.asc().nullsLast(),
        ),
        check(
            "trade_id_ulid",
            sql`(id ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'::text)`,
        ),
        check(
            "trade_side_check",
            sql`(side = ANY (ARRAY['buy'::text, 'sell'::text]))`,
        ),
        check("trade_units_check", sql`((units)::numeric > (0)::numeric)`),
    ],
);

export const transaction_annotationInStash = stash.table.withRLS(
    "transaction_annotation",
    {
        user: text()
            .notNull()
            .references(() => userInStash.id, { onDelete: "cascade" }),
        user_redbark_id: text().notNull(),
        account_id: text().notNull(),
        transaction_id: text().notNull(),
        category: text().notNull(),
        note: text().default("").notNull(),
        is_transfer: boolean().default(false).notNull(),
        updated_at: timestamp({ mode: "string", withTimezone: true })
            .default(sql`now()`)
            .notNull(),
        id: text().default(sql`stash.generate_ulid(NULL::text)`).primaryKey(),
        budget_id: text(),
    },
    (table) => [
        // The SQL migration narrows SET NULL to the nullable budget_id column.
        foreignKey({
            columns: [table.user, table.budget_id],
            foreignColumns: [budgetInStash.user, budgetInStash.id],
            name: "transaction_annotation_budget_id_fkey",
        }).onDelete("set null"),
        foreignKey({
            columns: [table.user, table.user_redbark_id],
            foreignColumns: [user_redbarkInStash.user, user_redbarkInStash.id],
            name: "transaction_annotation_owner_fkey",
        }).onDelete("cascade"),
        foreignKey({
            columns: [
                table.user_redbark_id,
                table.account_id,
                table.transaction_id,
            ],
            foreignColumns: [
                redbark_transactionInStash.user_redbark_id,
                redbark_transactionInStash.account_id,
                redbark_transactionInStash.id,
            ],
            name: "transaction_annotation_transaction_fkey",
        }).onDelete("cascade"),
        index("transaction_annotation_budget_id_idx")
            .using("btree", table.budget_id.asc().nullsLast())
            .where(sql`(budget_id IS NOT NULL)`),
        index("transaction_annotation_transaction_idx").using(
            "btree",
            table.user_redbark_id.asc().nullsLast(),
            table.account_id.asc().nullsLast(),
            table.transaction_id.asc().nullsLast(),
        ),
        unique(
            "transaction_annotation_user_user_redbark_id_account_id_tran_key",
        ).on(
            table.user,
            table.user_redbark_id,
            table.account_id,
            table.transaction_id,
        ),
        check(
            "transaction_annotation_category_check",
            sql`((length(category) >= 1) AND (length(category) <= 100))`,
        ),
        check(
            "transaction_annotation_id_ulid",
            sql`(id ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'::text)`,
        ),
        check("transaction_annotation_note_check", sql`(length(note) <= 1000)`),
    ],
);

export const transaction_categoryInStash = stash.table.withRLS(
    "transaction_category",
    {
        id: text().primaryKey(),
        name: text().notNull(),
        group_name: text().notNull(),
        group_position: integer().notNull(),
        position: integer().notNull(),
        colour: text(),
        icon: text(),
        active: boolean().default(true).notNull(),
    },
    (table) => [
        uniqueIndex("transaction_category_name_case_insensitive").using(
            "btree",
            sql`lower(name)`,
        ),
        unique("transaction_category_name_key").on(table.name),
        pgPolicy("transaction_category_read", {
            for: "select",
            to: ["postgres"],
            using: sql`true`,
        }),
        check(
            "transaction_category_group_position_check",
            sql`(group_position >= 0)`,
        ),
        check(
            "transaction_category_name_check",
            sql`((length(TRIM(BOTH FROM name)) >= 1) AND (length(TRIM(BOTH FROM name)) <= 100))`,
        ),
        check("transaction_category_position_check", sql`("position" >= 0)`),
    ],
);

export const transaction_ruleInStash = stash.table.withRLS(
    "transaction_rule",
    {
        id: text().default(sql`stash.generate_ulid(NULL::text)`).primaryKey(),
        user: text()
            .notNull()
            .references(() => userInStash.id, { onDelete: "cascade" }),
        name: text().notNull(),
        pattern: text().notNull(),
        category: text().notNull(),
        direction: text().default("any").notNull(),
        is_transfer: boolean().default(false).notNull(),
        enabled: boolean().default(true).notNull(),
        created_at: timestamp({ mode: "string", withTimezone: true })
            .default(sql`now()`)
            .notNull(),
        conditions: jsonb(),
    },
    (table) => [
        index("transaction_rule_user_idx").using(
            "btree",
            table.user.asc().nullsLast(),
            table.created_at.asc().nullsLast(),
        ),
        check(
            "transaction_rule_category_check",
            sql`((length(category) >= 1) AND (length(category) <= 100))`,
        ),
        check(
            "transaction_rule_conditions_check",
            sql`((conditions IS NULL) OR (conditions = 'null'::jsonb) OR (stash.transaction_rule_conditions_valid(conditions) AND (pattern = (conditions #>> '{0,0}'::text[]))))`,
        ),
        check(
            "transaction_rule_direction_check",
            sql`(direction = ANY (ARRAY['any'::text, 'income'::text, 'expense'::text]))`,
        ),
        check(
            "transaction_rule_id_ulid",
            sql`(id ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'::text)`,
        ),
        check(
            "transaction_rule_name_check",
            sql`((length(name) >= 1) AND (length(name) <= 120))`,
        ),
        check(
            "transaction_rule_pattern_check",
            sql`((length(pattern) >= 1) AND (length(pattern) <= 160) AND ((length(pattern) >= 2) OR (ascii(pattern) > 65535)))`,
        ),
    ],
);

export const userInStash = stash.table.withRLS(
    "user",
    {
        id: text().primaryKey(),
        name: text(),
        email: text().notNull(),
        emailVerified: timestamp({ mode: "string", precision: 3 }),
        image: text(),
        createdAt: timestamp({ mode: "string", precision: 3 })
            .default(sql`CURRENT_TIMESTAMP`)
            .notNull(),
        updatedAt: timestamp({ mode: "string", precision: 3 })
            .default(sql`CURRENT_TIMESTAMP`)
            .notNull(),
        username: text().notNull(),
        password: text(),
        currency: text().default("AUD"),
        redbark_api_key: text(),
        year_of_birth: bigint({ mode: "number" }),
    },
    (table) => [
        unique("User_email_key").on(table.email),
        unique("User_username_key").on(table.username),
    ],
);

export const user_preferencesInStash = stash.table.withRLS(
    "user_preferences",
    {
        financial_year_start_month: smallint().default(7).notNull(),
        financial_year_start_day: smallint().default(1).notNull(),
        financial_calendar_timezone: text(),
        whats_new_last_seen_version: text(),
        user: text()
            .primaryKey()
            .references(() => userInStash.id, {
                onDelete: "cascade",
                onUpdate: "cascade",
            }),
        modified_at: timestamp({ mode: "string", withTimezone: true })
            .default(sql`now()`)
            .notNull(),
        start_of_week: smallint().default(0).notNull(),
        cash_savings_target: bigint({ mode: "number" }),
        asset_alloc_etf: real().default(30).notNull(),
        asset_alloc_securities: real().default(10).notNull(),
        asset_alloc_crypto: real().default(0).notNull(),
        asset_alloc_cash: real().default(60).notNull(),
        eoy_cash_goal: real(),
        assumed_securities_market_return: real().default(6.8).notNull(),
        au_capital_gains_short_term_tax_rate: real().default(32),
        au_capital_gains_long_term_tax_rate: real().default(16),
        au_income_tax_rate: au_tax_bracketsInStash().default("30"),
        emergency_fund_months: smallint().default(6),
        crypto_trans_fee: real(),
        crypto_pricing_source: crypto_price_sourceInStash(),
        au_mls_surcharge_payable: boolean().default(true).notNull(),
        au_medicare_exemption: au_medicare_exemption_typeInStash()
            .default("none")
            .notNull(),
        au_tax_nonresident: boolean().default(false).notNull(),
        au_tax_working_holiday_maker: boolean().default(false).notNull(),
        is_stripe_integration_enabled: boolean().default(false).notNull(),
        stripe_api_key: text(),
        is_has_private_health: boolean(),
        use_historical_loan_rate_scenarios: boolean().default(true).notNull(),
    },
    (table) => [
        check(
            "user_preferences_financial_calendar_date_check",
            sql`
        ${table.financial_year_start_month} BETWEEN 1 AND 12
        AND ${table.financial_year_start_day} BETWEEN 1 AND CASE
            WHEN ${table.financial_year_start_month} = 2 THEN 28
            WHEN ${table.financial_year_start_month} IN (4, 6, 9, 11) THEN 30
            ELSE 31 END`,
        ),
        check(
            "user_preferences_financial_calendar_timezone_check",
            sql`
        ${table.financial_calendar_timezone} IS NULL
        OR length(${table.financial_calendar_timezone}) BETWEEN 1 AND 100`,
        ),
    ],
);

export const user_redbarkInStash = stash.table.withRLS(
    "user_redbark",
    {
        id: text().default(sql`stash.generate_ulid(NULL::text)`).primaryKey(),
        user: text()
            .notNull()
            .references(() => userInStash.id, {
                onDelete: "cascade",
                onUpdate: "cascade",
            }),
        remote_id: text().notNull(),
        plan: text(),
        status: text(),
        entitlements: jsonb(),
        limits: jsonb(),
        billing: jsonb(),
        timezone: text(),
        api_version: text(),
        modified_at: timestamp({ mode: "string", withTimezone: true }),
        last_synced_at: timestamp({ mode: "string", withTimezone: true }),
        created_at: timestamp({ mode: "string", withTimezone: true })
            .default(sql`now()`)
            .notNull(),
        payload: jsonb(),
        observed_at: timestamp({ mode: "string", withTimezone: true }),
    },
    (table) => [
        index("user_redbark_account_id_idx").using(
            "btree",
            table.remote_id.asc().nullsLast(),
        ),
        unique("user_redbark_id_user_key").on(table.id, table.user),
        unique("user_redbark_user_account_key").on(table.user, table.remote_id),
        check(
            "user_redbark_id_ulid",
            sql`(id ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'::text)`,
        ),
    ],
);

export const user_roleInStash = stash.table.withRLS(
    "user_role",
    {
        user: text()
            .primaryKey()
            .references(() => userInStash.id, { onDelete: "cascade" }),
        role: text().default("user").notNull(),
        updated_at: timestamp({ mode: "string", withTimezone: true })
            .default(sql`now()`)
            .notNull(),
    },
    () => [
        check(
            "user_role_role_check",
            sql`(role = ANY (ARRAY['admin'::text, 'user'::text]))`,
        ),
    ],
);

export const vehicleInStash = stash.table.withRLS(
    "vehicle",
    {
        id: text().default(sql`stash.generate_ulid(NULL::text)`).primaryKey(),
        user: text()
            .notNull()
            .references(() => userInStash.id, {
                onDelete: "cascade",
                onUpdate: "cascade",
            }),
        name: text(),
        loan_linked_liability: text(),
        purchase_value: real().notNull(),
        current_value: real().notNull(),
        added_value_accessories: real(),
        build_year: bigint({ mode: "number" }),
        model_year: bigint({ mode: "number" }),
        make: text(),
        model: text(),
        colour: text(),
        vin: text(),
        registration_number: text(),
        registration_state: text(),
        registration_linked_budget: text(),
        insurance_linked_budget: text(),
        servicing_linked_budget: text(),
        average_annual_kms: bigint({ mode: "number" }).default(10000),
        garaging_state: text(),
        condition: smallint(),
        is_manage_value: boolean().default(true),
        modified_at: timestamp({ mode: "string", withTimezone: true }),
        created_at: timestamp({ mode: "string", withTimezone: true })
            .default(sql`now()`)
            .notNull(),
        deleted_at: timestamp({ mode: "string", withTimezone: true }),
        wealth_purchase_value: numeric({ precision: 18, scale: 2 }),
        wealth_current_value: numeric({ precision: 18, scale: 2 }),
        currency: text().default("AUD").notNull(),
        valuation_date: date(),
        image: text(),
    },
    (table) => [
        foreignKey({
            columns: [table.user, table.insurance_linked_budget],
            foreignColumns: [budgetInStash.user, budgetInStash.id],
            name: "vehicle_insurance_linked_budget_fkey",
        }).onDelete("set null"),
        foreignKey({
            columns: [table.user, table.loan_linked_liability],
            foreignColumns: [liabilityInStash.user, liabilityInStash.id],
            name: "vehicle_loan_linked_liability_fkey",
        })
            .onUpdate("cascade")
            .onDelete("set null"),
        foreignKey({
            columns: [table.user, table.registration_linked_budget],
            foreignColumns: [budgetInStash.user, budgetInStash.id],
            name: "vehicle_registration_linked_budget_fkey",
        }).onDelete("set null"),
        foreignKey({
            columns: [table.user, table.servicing_linked_budget],
            foreignColumns: [budgetInStash.user, budgetInStash.id],
            name: "vehicle_servicing_linked_budget_fkey",
        }).onDelete("set null"),
        index("vehicle_insurance_budget_idx").using(
            "btree",
            table.user.asc().nullsLast(),
            table.insurance_linked_budget.asc().nullsLast(),
        ),
        index("vehicle_liability_idx").using(
            "btree",
            table.user.asc().nullsLast(),
            table.loan_linked_liability.asc().nullsLast(),
        ),
        index("vehicle_registration_budget_idx").using(
            "btree",
            table.user.asc().nullsLast(),
            table.registration_linked_budget.asc().nullsLast(),
        ),
        index("vehicle_servicing_budget_idx").using(
            "btree",
            table.user.asc().nullsLast(),
            table.servicing_linked_budget.asc().nullsLast(),
        ),
        index("vehicle_wealth_owner")
            .using(
                "btree",
                table.user.asc().nullsLast(),
                table.id.asc().nullsLast(),
            )
            .where(sql`(deleted_at IS NULL)`),
        check(
            "vehicle_id_ulid",
            sql`(id ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'::text)`,
        ),
        check(
            "vehicle_wealth_values",
            sql`(((wealth_purchase_value IS NULL) OR ((wealth_purchase_value >= (0)::numeric) AND (wealth_purchase_value < 'Infinity'::numeric))) AND ((wealth_current_value IS NULL) OR ((wealth_current_value >= (0)::numeric) AND (wealth_current_value < 'Infinity'::numeric))) AND (currency ~ '^[A-Z]{3}$'::text))`,
        ),
    ],
);

export const verification_tokenInStash = stash.table.withRLS(
    "verification_token",
    {
        identifier: text().notNull(),
        token: text().notNull(),
        expires: timestamp({ mode: "string", precision: 3 }).notNull(),
    },
    (table) => [
        primaryKey({
            columns: [table.identifier, table.token],
            name: "VerificationToken_pkey",
        }),
        index("VerificationToken_expires_idx").using(
            "btree",
            table.expires.asc().nullsLast(),
        ),
    ],
);

export const wealth_goalInStash = stash.table.withRLS(
    "wealth_goal",
    {
        id: text().default(sql`stash.generate_ulid(NULL::text)`).primaryKey(),
        user: text()
            .notNull()
            .references(() => userInStash.id, { onDelete: "cascade" }),
        name: text().notNull(),
        currency: customType<{ data: string }>({
            dataType: () => "stash.wealth_currency",
        })()
            .default("'AUD'")
            .notNull(),
        target_amount: customType<{ data: string }>({
            dataType: () => "stash.wealth_money",
        })().notNull(),
        saved_amount: customType<{ data: string }>({
            dataType: () => "stash.wealth_money",
        })().notNull(),
        target_date: date(),
        deleted_at: timestamp({ mode: "string", withTimezone: true }),
        created_at: timestamp({ mode: "string", withTimezone: true })
            .default(sql`now()`)
            .notNull(),
    },
    (table) => [
        uniqueIndex("wealth_goal_owner_id").using(
            "btree",
            table.user.asc().nullsLast(),
            table.id.asc().nullsLast(),
        ),
        check(
            "wealth_goal_id_ulid",
            sql`(id ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'::text)`,
        ),
        check(
            "wealth_goal_name_check",
            sql`((length(name) >= 1) AND (length(name) <= 160))`,
        ),
        check(
            "wealth_goal_target_amount_check",
            sql`((target_amount)::numeric > (0)::numeric)`,
        ),
    ],
);

export const wealth_planningInStash = stash.table.withRLS(
    "wealth_planning",
    {
        user: text()
            .notNull()
            .references(() => userInStash.id, { onDelete: "cascade" }),
        currency: text().default("AUD").notNull(),
        annual_income: customType<{ data: string }>({
            dataType: () => "stash.wealth_money",
        })().notNull(),
        annual_expenses: customType<{ data: string }>({
            dataType: () => "stash.wealth_money",
        })().notNull(),
        retirement_age: integer().notNull(),
        current_age: integer().notNull(),
        expected_return: numeric({ precision: 6, scale: 3 }).notNull(),
        inflation: numeric({ precision: 6, scale: 3 }).notNull(),
        withdrawal_rate: numeric({ precision: 6, scale: 3 }).notNull(),
        include_super: boolean().notNull(),
        updated_at: timestamp({ mode: "string", withTimezone: true })
            .default(sql`now()`)
            .notNull(),
    },
    (table) => [
        primaryKey({
            columns: [table.user, table.currency],
            name: "wealth_planning_pkey",
        }),
        check(
            "wealth_planning_currency_check",
            sql`${table.currency} ~ '^[A-Z]{3}$'`,
        ),
        check(
            "wealth_planning_current_age_check",
            sql`((current_age >= 18) AND (current_age <= 100))`,
        ),
        check(
            "wealth_planning_expected_return_check",
            sql`((expected_return >= ('-20'::integer)::numeric) AND (expected_return <= (30)::numeric))`,
        ),
        check(
            "wealth_planning_inflation_check",
            sql`((inflation >= (0)::numeric) AND (inflation <= (20)::numeric))`,
        ),
        check(
            "wealth_planning_retirement_age_check",
            sql`((retirement_age >= 18) AND (retirement_age <= 100))`,
        ),
        check(
            "wealth_planning_withdrawal_rate_check",
            sql`((withdrawal_rate > (0)::numeric) AND (withdrawal_rate <= (20)::numeric))`,
        ),
    ],
);

export const wealth_requestInStash = stash.table.withRLS(
    "wealth_request",
    {
        user: text()
            .notNull()
            .references(() => userInStash.id, { onDelete: "cascade" }),
        request_id: uuid().notNull(),
        command: jsonb().notNull(),
        result: jsonb().notNull(),
        created_at: timestamp({ mode: "string", withTimezone: true })
            .default(sql`now()`)
            .notNull(),
    },
    (table) => [
        primaryKey({
            columns: [table.user, table.request_id],
            name: "wealth_request_pkey",
        }),
        index("wealth_request_rate").using(
            "btree",
            table.user.asc().nullsLast(),
            table.created_at.desc().nullsFirst(),
        ),
    ],
);

export const wealth_snapshotInStash = stash.table.withRLS(
    "wealth_snapshot",
    {
        id: text().default(sql`stash.generate_ulid(NULL::text)`).primaryKey(),
        user: text()
            .notNull()
            .references(() => userInStash.id, { onDelete: "cascade" }),
        date: date().notNull(),
        currency: customType<{ data: string }>({
            dataType: () => "stash.wealth_currency",
        })()
            .default("'AUD'")
            .notNull(),
        assets: customType<{ data: string }>({
            dataType: () => "stash.wealth_money",
        })().notNull(),
        liabilities: customType<{ data: string }>({
            dataType: () => "stash.wealth_money",
        })().notNull(),
        super: customType<{ data: string }>({
            dataType: () => "stash.wealth_money",
        })().notNull(),
        excluded_currencies: text().array().notNull(),
        incomplete: boolean().notNull(),
        created_at: timestamp({ mode: "string", withTimezone: true })
            .default(sql`now()`)
            .notNull(),
        net_worth: numeric().generatedAlwaysAs(
            sql`(((assets)::numeric + (super)::numeric) - (liabilities)::numeric)`,
        ),
        capture_kind: text().default("manual").notNull(),
        details: jsonb(),
    },
    (table) => [
        index("wealth_snapshot_monthly_owner_date")
            .using(
                "btree",
                table.user.asc().nullsLast(),
                table.date.desc().nullsFirst(),
                table.currency.asc().nullsLast(),
            )
            .where(sql`(capture_kind = 'monthly'::text)`),
        index("wealth_snapshot_owner").using(
            "btree",
            table.user.asc().nullsLast(),
            table.id.asc().nullsLast(),
        ),
        unique("wealth_snapshot_user_date_currency_key").on(
            table.user,
            table.date,
            table.currency,
        ),
        check(
            "wealth_snapshot_capture_kind",
            sql`(capture_kind = ANY (ARRAY['manual'::text, 'daily'::text, 'monthly'::text]))`,
        ),
        check(
            "wealth_snapshot_id_ulid",
            sql`(id ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'::text)`,
        ),
        check(
            "wealth_snapshot_monthly_details",
            sql`(((capture_kind <> 'monthly'::text) AND (details IS NULL)) OR ((capture_kind = 'monthly'::text) AND (EXTRACT(day FROM date) = (1)::numeric) AND (details IS NOT NULL) AND (details @> '{"version": 1}'::jsonb) AND (jsonb_typeof((details -> 'assets'::text)) = 'array'::text) AND (jsonb_typeof((details -> 'accounts'::text)) = 'array'::text) AND (jsonb_typeof((details -> 'holdings'::text)) = 'array'::text) AND (jsonb_typeof((details -> 'superAccounts'::text)) = 'array'::text) AND (jsonb_typeof((details -> 'liabilities'::text)) = 'array'::text) AND (details ?& ARRAY['assets'::text, 'accounts'::text, 'holdings'::text, 'superAccounts'::text, 'liabilities'::text])))`,
        ),
    ],
);

export const wealth_snapshot_jobInStash = stash.table.withRLS(
    "wealth_snapshot_job",
    {
        user: text()
            .primaryKey()
            .references(() => userInStash.id, { onDelete: "cascade" }),
        last_attempt_at: timestamp({
            mode: "string",
            withTimezone: true,
        }).notNull(),
        snapshot_date: date().notNull(),
        status: text().notNull(),
        error_code: text(),
    },
    () => [
        check(
            "wealth_snapshot_job_status_check",
            sql`(status = ANY (ARRAY['complete'::text, 'failed'::text]))`,
        ),
    ],
);
export const asset_dtoInStash = stash
    .view("asset_dto", { user: text(), id: text(), data: jsonb() })
    .with({ securityInvoker: true })
    .as(
        sql`SELECT property."user", property.id, jsonb_build_object('id', property.id, 'kind', 'property', 'name', COALESCE(property.name, 'Property'::text), 'currency', property.currency, 'purchaseValue', COALESCE(property.wealth_purchase_value, property.purchase_value::numeric), 'currentValue', COALESCE(property.wealth_current_value, property.current_value::numeric), 'valuationDate', property.valuation_date, 'liabilityIds', array_remove(ARRAY[property.loan1_linked_liability, property.loan2_linked_liability, property.loan3_linked_liability, property.loan4_linked_liability], NULL::text), 'isPrimaryResidence', property.is_primary_residence) AS data FROM stash.property WHERE property.deleted_at IS NULL UNION ALL SELECT vehicle."user", vehicle.id, jsonb_build_object('id', vehicle.id, 'kind', 'vehicle', 'name', COALESCE(vehicle.name, 'Vehicle'::text), 'currency', vehicle.currency, 'purchaseValue', COALESCE(vehicle.wealth_purchase_value, vehicle.purchase_value::numeric), 'currentValue', COALESCE(vehicle.wealth_current_value, vehicle.current_value::numeric), 'valuationDate', vehicle.valuation_date, 'liabilityIds', array_remove(ARRAY[vehicle.loan_linked_liability], NULL::text), 'isPrimaryResidence', false) AS data FROM stash.vehicle WHERE vehicle.deleted_at IS NULL UNION ALL SELECT other_asset."user", other_asset.id, jsonb_build_object('id', other_asset.id, 'kind', 'other', 'name', other_asset.name, 'currency', other_asset.currency, 'purchaseValue', other_asset.purchase_value, 'currentValue', other_asset.current_value, 'valuationDate', other_asset.valuation_date, 'liabilityIds', array_remove(ARRAY[other_asset.linked_liability], NULL::text), 'isPrimaryResidence', false) AS data FROM stash.other_asset WHERE other_asset.deleted_at IS NULL`,
    );

export const asset_valuation_dtoInStash = stash
    .view("asset_valuation_dto", { user: text(), id: text(), data: jsonb() })
    .with({ securityInvoker: true })
    .as(
        sql`WITH assets AS ( SELECT property."user", property.id, 'property'::text AS kind, COALESCE(property.name, 'Property'::text) AS name, property.currency FROM stash.property UNION ALL SELECT vehicle."user", vehicle.id, 'vehicle'::text AS text, COALESCE(vehicle.name, 'Vehicle'::text) AS "coalesce", vehicle.currency FROM stash.vehicle UNION ALL SELECT other_asset."user", other_asset.id, 'other'::text AS text, other_asset.name, other_asset.currency FROM stash.other_asset ) SELECT v."user", v.id, jsonb_build_object('id', v.id, 'assetId', v.asset_id, 'assetName', a.name, 'currency', a.currency, 'kind', v.kind, 'value', v.value, 'date', v.date) AS data FROM stash.asset_valuation v JOIN assets a ON a.id = v.asset_id AND a.kind = v.kind AND a."user" = v."user"`,
    );

export const bank_account_dtoInStash = stash
    .view("bank_account_dto", { user: text(), id: text(), data: jsonb() })
    .with({ securityInvoker: true })
    .as(
        sql`SELECT a."user", a.id, jsonb_build_object('id', a.id, 'name', COALESCE(a.nickname, a.name, 'Bank account'::text), 'nickname', a.nickname, 'bankName', COALESCE(a.name, 'Bank account'::text), 'type', COALESCE(a.type, 'unknown'::text), 'currency', upper(COALESCE(b.currency, a.currency, 'UNKNOWN'::text)), 'balance', stash.wealth_bank_major(b.current_amount, COALESCE(b.currency, a.currency)), 'institution', a.institution_name, 'freshness', b.freshness, 'observedAt', b.observed_at) AS data FROM stash.redbark_account a JOIN stash.user_redbark u ON u.id = a.user_redbark_id AND u."user" = a."user" LEFT JOIN stash.redbark_balance b ON b.user_redbark_id = u.id AND b.account_id = a.id AND b.deleted_at IS NULL WHERE a.deleted_at IS NULL`,
    );

export const budget_dtoInStash = stash
    .view("budget_dto", { user: text(), id: text(), data: jsonb() })
    .with({ securityInvoker: true })
    .as(
        sql`SELECT "user", id, jsonb_build_object('id', id, 'name', name, 'direction', direction, 'amount', amount, 'currency', currency, 'frequency', frequency, 'nextDue', next_due, 'additionalDates', additional_dates, 'excludedDates', excluded_dates) AS data FROM stash.budget WHERE deleted_at IS NULL`,
    );

export const dividend_dtoInStash = stash
    .view("dividend_dto", { user: text(), id: text(), data: jsonb() })
    .with({ securityInvoker: true })
    .as(
        sql`SELECT d."user", d.id, jsonb_build_object('id', d.id, 'holdingId', d.holding_id, 'holdingName', h.name, 'currency', h.currency, 'amount', d.amount, 'franking', d.franking, 'withheld', d.withheld, 'date', d.date) AS data FROM stash.dividend d JOIN stash.holding h ON h.id = d.holding_id AND h."user" = d."user"`,
    );

export const holding_dtoInStash = stash
    .view("holding_dto", { user: text(), id: text(), data: jsonb() })
    .with({ securityInvoker: true })
    .as(
        sql`SELECT "user", id, jsonb_build_object('id', id, 'symbol', symbol, 'name', name, 'type', type, 'currency', currency, 'units', units, 'currentPrice', current_price, 'priceDate', price_date) AS data FROM stash.holding`,
    );

export const income_account_dtoInStash = stash
    .view("income_account_dto", {
        user: text(),
        id: text(),
        deleted_at: timestamp({ mode: "string", withTimezone: true }),
        data: jsonb(),
    })
    .with({ securityInvoker: true })
    .as(
        sql`SELECT a."user", a.id, a.deleted_at, jsonb_build_object('id', a.id, 'connectionId', a.user_redbark_id, 'name', COALESCE(a.nickname, a.name, 'Bank account'::text), 'currency', upper(COALESCE(a.currency, 'UNKNOWN'::text))) AS data FROM stash.redbark_account a JOIN stash.user_redbark u ON u.id = a.user_redbark_id AND u."user" = a."user"`,
    );

export const income_employer_dtoInStash = stash
    .view("income_employer_dto", { user: text(), id: text(), data: jsonb() })
    .with({ securityInvoker: true })
    .as(
        sql`SELECT employer."user", employer.id, jsonb_build_object('id', employer.id, 'legalName', COALESCE(employer.legal_name, 'Employer'::text), 'abn', employer.au_abn, 'domain', employer.domain, 'shared', false) AS data FROM stash.employer WHERE employer."user" IS NOT NULL AND employer.deleted_at IS NULL UNION SELECT e."user", m.id, jsonb_build_object('id', m.id, 'legalName', COALESCE(m.legal_name, 'Employer'::text), 'abn', m.au_abn, 'domain', m.domain, 'shared', true) AS data FROM stash.employer m JOIN stash.employment e ON e.employer = m.id WHERE m."user" IS NULL AND m.deleted_at IS NULL AND e.deleted_at IS NULL`,
    );

export const income_employment_dtoInStash = stash
    .view("income_employment_dto", {
        user: text(),
        id: text(),
        deleted_at: timestamp({ mode: "string", withTimezone: true }),
        data: jsonb(),
    })
    .with({ securityInvoker: true })
    .as(
        sql`SELECT e."user", e.id, e.deleted_at, jsonb_build_object('id', e.id, 'employerId', e.employer, 'employerName', m.legal_name, 'employer', CASE WHEN m.id IS NOT NULL THEN jsonb_build_object('id', m.id, 'legalName', COALESCE(m.legal_name, 'Employer'::text), 'abn', m.au_abn, 'domain', m.domain, 'shared', m."user" IS NULL) ELSE NULL::jsonb END, 'type', e.type, 'status', e.status, 'startDate', e.start_date, 'resignDate', e.resign_date, 'endDate', e.end_date, 'annualSalary', e.annual_salary, 'netPay', e.net_pay, 'currency', upper(e.pay_currency), 'payFrequency', e.pay_frequency, 'payDayOfWeek', e.pay_day_of_week, 'payDayOfMonth', e.pay_day_of_month, 'secondPayDayOfMonth', e.pay_day_of_month_2, 'annualBonusAmount', e.annual_bonus_amount, 'annualBonusPercent', e.annual_bonus_percent, 'bonusFrequency', e.annual_bonus_pay_frequency, 'superPercent', e.au_super_percent, 'claimTaxFreeThreshold', NOT e.au_tax_no_taxfree_threshold, 'linkedAccountId', e.linked_pay_account) AS data FROM stash.employment e LEFT JOIN stash.employer m ON m.id = e.employer AND (m."user" = e."user" OR m."user" IS NULL)`,
    );

export const income_property_dtoInStash = stash
    .view("income_property_dto", {
        user: text(),
        id: text(),
        deleted_at: timestamp({ mode: "string", withTimezone: true }),
        data: jsonb(),
    })
    .with({ securityInvoker: true })
    .as(
        sql`SELECT "user", id, deleted_at, jsonb_build_object('id', id, 'name', COALESCE(name, 'Property'::text), 'currency', currency) AS data FROM stash.property`,
    );

export const income_rental_dtoInStash = stash
    .view("income_rental_dto", {
        user: text(),
        id: text(),
        deleted_at: timestamp({ mode: "string", withTimezone: true }),
        data: jsonb(),
    })
    .with({ securityInvoker: true })
    .as(
        sql`SELECT r."user", r.id, r.deleted_at, jsonb_build_object('id', r.id, 'name', r.name, 'propertyId', r.property_id, 'propertyName', COALESCE(p.name, 'Property'::text), 'amount', r.amount, 'currency', r.currency, 'frequency', r.frequency, 'startDate', r.start_date, 'endDate', r.end_date, 'nextDue', r.next_due, 'linkedAccountId', r.linked_account) AS data FROM stash.rental_income r JOIN stash.property p ON p.id = r.property_id AND p."user" = r."user"`,
    );

export const income_rule_dtoInStash = stash
    .view("income_rule_dto", { user: text(), id: text(), data: jsonb() })
    .with({ securityInvoker: true })
    .as(
        sql`SELECT "user", id, jsonb_build_object('id', id, 'name', name, 'provider', provider, 'field', field, 'metadataKey', metadata_key, 'match', match, 'pattern', pattern, 'connectionId', connection_id, 'accountId', account_id, 'target', jsonb_strip_nulls(jsonb_build_object('type', target_type, 'id', target_id)), 'enabled', enabled) AS data FROM stash.income_rule WHERE deleted_at IS NULL`,
    );

export const income_stripe_dtoInStash = stash
    .view("income_stripe_dto", { user: text(), id: text(), data: jsonb() })
    .with({ securityInvoker: true })
    .as(
        sql`SELECT "user", id, jsonb_build_object('id', id, 'remoteId', remote_id, 'name', name, 'livemode', livemode, 'disabledAt', disabled_at, 'lastSuccessAt', last_success_at, 'lastErrorCode', last_error_code, 'failureCount', failure_count, 'nextSyncAt', next_sync_at, 'syncing', COALESCE(lease_until > now(), false)) AS data FROM stash.stripe_connection`,
    );

export const liability_dtoInStash = stash
    .view("liability_dto", { user: text(), id: text(), data: jsonb() })
    .with({ securityInvoker: true })
    .as(
        sql`SELECT d."user", d.id, d.data || jsonb_build_object('balanceSource', l.balance_source, 'effectiveBalance', CASE WHEN l.balance_source = 'bank'::text THEN CASE WHEN (a.data ->> 'balance'::text) IS NOT NULL AND (a.data ->> 'currency'::text) = l.currency THEN GREATEST(- ((a.data ->> 'balance'::text)::numeric), 0::numeric) ELSE NULL::numeric END ELSE (d.data ->> 'currentBalance'::text)::numeric END, 'bankCredit', CASE WHEN l.balance_source = 'bank'::text AND (a.data ->> 'currency'::text) = l.currency THEN GREATEST((a.data ->> 'balance'::text)::numeric, 0::numeric) ELSE 0::numeric END, 'bankFreshness', a.data ->> 'freshness'::text, 'bankObservedAt', a.data ->> 'observedAt'::text) AS data FROM ( SELECT liability."user", liability.id, jsonb_build_object('id', liability.id, 'name', COALESCE(liability.name, 'Liability'::text), 'type', COALESCE(liability.wealth_type, CASE liability.type::text WHEN 'car'::text THEN 'vehicle'::text WHEN 'credit_card'::text THEN 'credit'::text WHEN 'loan'::text THEN 'personal'::text ELSE 'other'::text END), 'currency', liability.currency, 'startBalance', COALESCE(liability.wealth_start_balance, liability.start_balance::numeric), 'currentBalance', COALESCE(liability.current_balance, liability.start_balance::numeric), 'interestRate', COALESCE(liability.wealth_interest_rate, liability.interest_rate_annum::numeric, 0::numeric), 'minimumPayment', COALESCE(liability.wealth_minimum_payment, liability.min_payment_amount::numeric, 0::numeric), 'frequency', COALESCE(liability.wealth_frequency, CASE liability.min_payment_freq::text WHEN 'annum'::text THEN 'year'::text WHEN 'week'::text THEN 'week'::text WHEN 'fortnight'::text THEN 'fortnight'::text ELSE 'month'::text END), 'linkedAccountId', liability.linked_account) AS data FROM stash.liability WHERE liability.deleted_at IS NULL) d JOIN stash.liability l ON l.id = d.id AND l."user" = d."user" LEFT JOIN stash.bank_account_dto a ON a.id = l.linked_account AND a."user" = l."user"`,
    );

export const liability_payment_dtoInStash = stash
    .view("liability_payment_dto", { user: text(), id: text(), data: jsonb() })
    .with({ securityInvoker: true })
    .as(
        sql`SELECT p."user", p.id, jsonb_build_object('id', p.id, 'liabilityId', p.liability_id, 'liabilityName', COALESCE(l.name, 'Liability'::text), 'currency', l.currency, 'principal', p.principal, 'interest', p.interest, 'fees', p.fees, 'date', p.date) AS data FROM stash.liability_payment p JOIN stash.liability l ON l.id = p.liability_id AND l."user" = p."user"`,
    );

export const redbark_accountsInStash = stash
    .view("redbark_accounts", {
        source_account_id: text(),
        id: text(),
        payload: jsonb(),
        observed_at: timestamp({ mode: "string", withTimezone: true }),
        changed_at: timestamp({ mode: "string", withTimezone: true }),
        user_redbark_id: text(),
    })
    .with({ securityInvoker: true })
    .as(
        sql`SELECT u.remote_id AS source_account_id, a.id, a.payload, a.observed_at, a.changed_at, a.user_redbark_id FROM stash.redbark_account a JOIN stash.user_redbark u ON u.id = a.user_redbark_id WHERE a.deleted_at IS NULL`,
    );

export const redbark_consumer_healthInStash = stash
    .view("redbark_consumer_health", {
        id: uuid(),
        source_account_id: text(),
        scheduled_hour: timestamp({ mode: "string", withTimezone: true }),
        started_at: timestamp({ mode: "string", withTimezone: true }),
        finished_at: timestamp({ mode: "string", withTimezone: true }),
        status: text(),
        task_count: bigint({ mode: "number" }),
        pending: bigint({ mode: "number" }),
        failed: bigint({ mode: "number" }),
        skipped: bigint({ mode: "number" }),
        rows_seen: numeric(),
        next_attempt_at: timestamp({ mode: "string", withTimezone: true }),
    })
    .with({ securityInvoker: true })
    .as(
        sql`SELECT c.id, c.source_account_id, c.scheduled_hour, c.started_at, c.finished_at, c.status, count(t.id) AS task_count, count(t.id) FILTER (WHERE t.status = 'pending'::text) AS pending, count(t.id) FILTER (WHERE t.status = 'failed'::text) AS failed, count(t.id) FILTER (WHERE t.status = 'skipped'::text) AS skipped, COALESCE(sum(t.rows_seen), 0::numeric) AS rows_seen, min(t.available_at) FILTER (WHERE t.status = 'pending'::text) AS next_attempt_at FROM stash.redbark_consumer_cycle c LEFT JOIN stash.redbark_consumer_task t ON t.cycle_id = c.id GROUP BY c.id`,
    );

export const redbark_transactionsInStash = stash
    .view("redbark_transactions", {
        source_account_id: text(),
        account_id: text(),
        id: text(),
        date: text(),
        status: text(),
        payload: jsonb(),
        observed_at: timestamp({ mode: "string", withTimezone: true }),
        changed_at: timestamp({ mode: "string", withTimezone: true }),
        user_redbark_id: text(),
        merchant_name: text(),
        merchant_category_code: text(),
        reference: text(),
        extended_description: text(),
        merchant_id: text(),
        merchant_identity: jsonb(),
    })
    .with({ securityInvoker: true })
    .as(
        sql`SELECT u.remote_id AS source_account_id, t.account_id, t.id, t.date, t.status, t.payload, t.observed_at, t.changed_at, t.user_redbark_id, t.merchant_name, t.merchant_category_code, t.reference, t.extended_description, t.merchant_id, m.identity AS merchant_identity FROM stash.redbark_transaction t JOIN stash.user_redbark u ON u.id = t.user_redbark_id LEFT JOIN stash.merchant m ON m.id = t.merchant_id WHERE t.deleted_at IS NULL`,
    );

export const super_account_dtoInStash = stash
    .view("super_account_dto", { user: text(), id: text(), data: jsonb() })
    .with({ securityInvoker: true })
    .as(
        sql`SELECT "user", id, jsonb_build_object('id', id, 'name', name, 'currency', currency, 'balance', balance, 'balanceDate', balance_date) AS data FROM stash.super_account`,
    );

export const super_contribution_dtoInStash = stash
    .view("super_contribution_dto", { user: text(), id: text(), data: jsonb() })
    .with({ securityInvoker: true })
    .as(
        sql`SELECT c."user", c.id, jsonb_build_object('id', c.id, 'accountId', c.account_id, 'accountName', a.name, 'currency', a.currency, 'type', c.type, 'amount', c.amount, 'tax', c.tax, 'date', c.date) AS data FROM stash.super_contribution c JOIN stash.super_account a ON a.id = c.account_id AND a."user" = c."user"`,
    );

export const trade_dtoInStash = stash
    .view("trade_dto", { user: text(), id: text(), data: jsonb() })
    .with({ securityInvoker: true })
    .as(
        sql`SELECT t."user", t.id, jsonb_build_object('id', t.id, 'holdingId', t.holding_id, 'holdingName', h.name, 'currency', h.currency, 'side', t.side, 'units', t.units, 'price', t.price, 'fees', t.fees, 'date', t.date) AS data FROM stash.trade t JOIN stash.holding h ON h.id = t.holding_id AND h."user" = t."user"`,
    );

export const wealth_goal_dtoInStash = stash
    .view("wealth_goal_dto", { user: text(), id: text(), data: jsonb() })
    .with({ securityInvoker: true })
    .as(
        sql`SELECT "user", id, jsonb_build_object('id', id, 'name', name, 'currency', currency, 'targetAmount', target_amount, 'savedAmount', saved_amount, 'targetDate', target_date) AS data FROM stash.wealth_goal WHERE deleted_at IS NULL`,
    );

export const wealth_snapshot_dtoInStash = stash
    .view("wealth_snapshot_dto", { user: text(), id: text(), data: jsonb() })
    .with({ securityInvoker: true })
    .as(
        sql`SELECT "user", id, jsonb_build_object('id', id, 'date', date, 'currency', currency, 'assets', assets, 'liabilities', liabilities, 'super', super, 'excludedCurrencies', excluded_currencies, 'incomplete', incomplete) AS data FROM stash.wealth_snapshot`,
    );
