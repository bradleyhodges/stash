import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { budgetPlanCommandSchema } from "@repo/shared/budget/schemas";
import { createPublicId, fromPublicId } from "@repo/shared/records/identifiers";
import {
    MAX_BUDGET_CATEGORY_ORDER,
    MAX_BUDGET_ITEM_ORDER,
} from "@repo/shared/transactions/category-limits";
import postgres from "postgres";
import { writeBudgetPlanInTransaction } from "../budget/write";
import { writeTransactionInTransaction } from "../transactions/write";

/** Migrations and fixtures run only in a disposable local database and roll back together. */
async function main() {
    const url = process.env.CATEGORIES_TEST_DATABASE_URL;
    if (
        !url ||
        !["127.0.0.1", "localhost"].includes(new URL(url).hostname) ||
        new URL(url).pathname !== "/transaction_categories_test"
    )
        throw new Error(
            "CATEGORIES_TEST_DATABASE_URL must name local transaction_categories_test",
        );
    const db = postgres(url, { max: 1, onnotice: () => {} });
    const rollback = Symbol("rollback");
    const migration = (name: string) =>
        readFile(
            new URL(`../../setup/supabase/migrations/${name}`, import.meta.url),
            "utf8",
        );
    try {
        await db.begin(async (sql) => {
            await sql.unsafe(`
                do $roles$ begin
                    if not exists(select 1 from pg_roles where rolname='anon') then create role anon; end if;
                    if not exists(select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
                    if not exists(select 1 from pg_roles where rolname='service_role') then create role service_role; end if;
                end $roles$;
                create table stash."user" (id text primary key);
                create table stash.user_redbark(id text primary key, "user" text);
                create table stash.redbark_account(id text, user_redbark_id text, "user" text, deleted_at timestamptz);
                create table stash.redbark_transaction(id text, account_id text, user_redbark_id text, deleted_at timestamptz);
                create table stash.wealth_budget(id text primary key);
                create table stash.budget_editor_state("user" text primary key,revision text default 'initial',category_order text[] default '{}',item_order text[] default '{}',visible_columns text[] default '{monthly,weekly}',updated_at timestamptz,check(cardinality(category_order)<=100 and cardinality(item_order)<=1000));
                alter table stash.budget_editor_state add constraint budget_editor_state_visible_columns_check check (visible_columns <@ array['merchant','cadence','monthly','weekly','yearly','account','priority','status']);
            `);
            const relational = await migration(
                "20261008074251_redbark_relational_resources.sql",
            );
            await sql.unsafe(
                await migration(
                    "20261012074502_budget_display_preferences.sql",
                ),
            );
            await sql.unsafe(
                relational.slice(
                    relational.indexOf("CREATE TABLE stash.redbark_category"),
                    relational.indexOf(
                        "CREATE TABLE stash.redbark_account_details",
                    ),
                ),
            );
            await sql.unsafe(
                await migration(
                    "20261012052515_redbark_category_tabler_icon.sql",
                ),
            );
            await sql.unsafe(
                await migration("20261009065000_transaction_automation.sql"),
            );
            // The isolated category fixture uses current rule IDs without installing unrelated tables.
            await sql`alter table stash.transaction_rule alter column id drop default, alter column id type text using id::text`;
            await sql`insert into stash."user" values ('owner'),('other'),('no-feed')`;
            await sql`insert into stash.user_redbark values ('connection','owner'),('connection-two','owner'),('foreign','other')`;
            await sql`insert into stash.redbark_account values ('account','connection','owner',null)`;
            await sql`insert into stash.redbark_transaction values ('payment','account','connection',null)`;
            await sql`insert into stash.transaction_annotation("user",user_redbark_id,account_id,transaction_id,category) values ('owner','connection','account','payment','Legacy category')`;
            const legacyRuleId = fromPublicId("rule", createPublicId("rule"));
            await sql`insert into stash.transaction_rule(id,"user",name,pattern,category) values (${legacyRuleId},'owner','Legacy rule','Legacy','Legacy category')`;
            await sql.unsafe(
                await migration(
                    "20261010064322_shared_transaction_categories.sql",
                ),
            );
            await sql`alter table stash.transaction_rule add column conditions jsonb`;
            await sql.unsafe(
                await migration(
                    "20261012072155_live_transaction_categories.sql",
                ),
            );
            const add = async (
                id: string,
                name: string,
                options: {
                    connection?: string;
                    parent?: string;
                    unresolved?: boolean;
                    archived?: boolean;
                    deleted?: boolean;
                } = {},
            ) => {
                await sql`insert into stash.redbark_category(user_redbark_id,id,payload,parent_id,observed_at,changed_at,deleted_at) values(${options.connection ?? "connection"},${id},${sql.json({ name, parent: options.parent ?? null, archived: options.archived ?? false })},${options.unresolved ? null : (options.parent ?? null)},now(),now(),${options.deleted ? "2026-10-01" : null})`;
            };
            await add("housing", "Housing");
            for (const name of [
                "Utilities",
                "New live category",
                " Padded live category ",
            ])
                await add(name, name, { parent: "housing" });
            await add("archived", "Archived", {
                parent: "housing",
                archived: true,
            });
            await add("deleted", "Deleted", {
                parent: "housing",
                deleted: true,
            });
            await add("orphan", "Unresolved", {
                parent: "unobserved",
                unresolved: true,
            });
            await add("retired-parent", "Retired group", { archived: true });
            await add("retired-child", "Unavailable ancestor", {
                parent: "retired-parent",
            });
            await add("deleted-parent", "Deleted group", { deleted: true });
            await add("deleted-child", "Deleted ancestor", {
                parent: "deleted-parent",
            });
            await add("foreign-category", "Other owner category", {
                connection: "foreign",
            });
            await add("housing", "Second group", {
                connection: "connection-two",
            });
            await add("second", "Second connection category", {
                connection: "connection-two",
                parent: "housing",
            });
            await add("nested-parent", "Nested group", { parent: "housing" });
            await add("nested-leaf", "Nested leaf", {
                parent: "nested-parent",
            });
            await add("cycle-one", "Cycle one", {
                parent: "cycle-two",
                unresolved: true,
            });
            await add("cycle-two", "Cycle two", { parent: "cycle-one" });
            await sql`update stash.redbark_category set parent_id='cycle-two' where id='cycle-one'`;
            assert.equal(
                (
                    await sql`select count(*)::int as total from stash.transaction_category`
                )[0].total,
                24,
            );
            assert.equal(
                (
                    await sql`select count(*)::int as total from pg_constraint where conname in ('transaction_annotation_category_fkey','transaction_rule_category_fkey')`
                )[0].total,
                0,
            );
            const functions =
                await sql`select prosecdef,proconfig from pg_proc where proname in ('stash_validate_transaction_category','stash_transaction_category_available','stash_transaction_category_names')`;
            assert.equal(functions.length, 3);
            for (const fn of functions) {
                assert.equal(fn.prosecdef, false);
                assert.ok(fn.proconfig.includes('search_path=""'));
            }
            for (const role of ["anon", "authenticated"]) {
                assert.equal(
                    (
                        await sql`select has_function_privilege(${role},'stash.stash_transaction_category_names(text)','EXECUTE') as allowed`
                    )[0].allowed,
                    false,
                );
                assert.equal(
                    (
                        await sql`select has_function_privilege(${role},'stash.stash_transaction_category_available(text,text)','EXECUTE') as allowed`
                    )[0].allowed,
                    false,
                );
                await assert.rejects(
                    () =>
                        sql.savepoint(async (tx) => {
                            await tx`set local role ${tx(role)}`;
                            await tx`select stash.stash_transaction_category_available('other','Other owner category')`;
                        }),
                    (error: unknown) =>
                        error instanceof postgres.PostgresError &&
                        error.code === "42501",
                );
            }
            const rule = {
                id: legacyRuleId,
                name: "Utility payments",
                pattern: "Provider",
                category: "Legacy category",
                direction: "expense" as const,
                isTransfer: false,
                enabled: true,
            };
            for (const insert of [
                () =>
                    sql.savepoint(async (tx) => {
                        await tx`insert into stash.transaction_rule(id,"user",name,pattern,category) values (${fromPublicId("rule", createPublicId("rule"))},'owner','New rule','Provider','Legacy category')`;
                    }),
                () =>
                    sql.savepoint(async (tx) => {
                        await tx`insert into stash.transaction_annotation("user",user_redbark_id,account_id,transaction_id,category) values ('owner','connection','account','new-payment','Legacy category')`;
                    }),
            ])
                await assert.rejects(
                    insert,
                    (error: unknown) =>
                        error instanceof postgres.PostgresError &&
                        error.code === "23514",
                );
            const annotation = {
                action: "annotate" as const,
                connectionId: "connection",
                accountId: "account",
                transactionId: "payment",
                category: "Legacy category",
                note: "Reviewed",
                isTransfer: false,
            };
            await writeTransactionInTransaction(sql, "owner", annotation);
            // A disabled rule may retain its historical label until a current category is chosen.
            await writeTransactionInTransaction(sql, "owner", {
                action: "rule.save",
                rule: { ...rule, enabled: false },
            });
            await assert.rejects(
                () =>
                    writeTransactionInTransaction(sql, "owner", {
                        action: "rule.save",
                        rule,
                    }),
                /Choose an available category/,
            );
            assert.equal(
                (
                    await sql`select category from stash.transaction_annotation`
                )[0].category,
                "Legacy category",
            );
            const invalid = [
                "Invented",
                "utilities",
                "Housing",
                "Other owner category",
                "Archived",
                "Deleted",
                "Unresolved",
                "Unavailable ancestor",
                "Deleted ancestor",
                "Nested group",
                "Cycle one",
            ];
            for (const category of invalid) {
                for (const command of [
                    { ...annotation, category },
                    {
                        action: "rule.save" as const,
                        rule: { ...rule, category },
                    },
                ])
                    await assert.rejects(
                        () =>
                            writeTransactionInTransaction(
                                sql,
                                "owner",
                                command,
                            ),
                        /Choose an available category/,
                    );
                for (const table of [
                    "transaction_annotation",
                    "transaction_rule",
                ])
                    await assert.rejects(
                        () =>
                            sql.savepoint(async (tx) => {
                                await tx`update stash.${tx(table)} set category=${category}`;
                            }),
                        (error: unknown) =>
                            error instanceof postgres.PostgresError &&
                            error.code === "23514",
                    );
            }
            await assert.rejects(
                () =>
                    writeTransactionInTransaction(sql, "owner", {
                        action: "rule.save",
                        rule: {
                            ...rule,
                            id: fromPublicId("rule", createPublicId("rule")),
                        },
                    }),
                /Choose an available category/,
            );
            await assert.rejects(
                () =>
                    sql.savepoint(async (tx) => {
                        await tx`update stash.transaction_rule set "user"='other' where id=${rule.id}`;
                    }),
                /Choose an available category/,
            );
            for (const category of [
                "Utilities",
                "New live category",
                "Second connection category",
                "Nested leaf",
                " Padded live category ",
            ]) {
                await writeTransactionInTransaction(sql, "owner", {
                    ...annotation,
                    category,
                });
                await writeTransactionInTransaction(sql, "owner", {
                    action: "rule.save",
                    rule: { ...rule, category },
                });
                assert.equal(
                    (
                        await sql`select category from stash.transaction_annotation`
                    )[0].category,
                    category,
                );
            }
            await assert.rejects(
                () => writeTransactionInTransaction(sql, "other", annotation),
                /Transaction is unavailable/,
            );
            await assert.rejects(
                () =>
                    writeTransactionInTransaction(sql, "other", {
                        action: "rule.save",
                        rule,
                    }),
                /Rule is unavailable/,
            );
            await sql`update stash.redbark_category set payload=payload||'{"archived":true}'::jsonb where id=' Padded live category '`;
            await writeTransactionInTransaction(sql, "owner", {
                ...annotation,
                category: " Padded live category ",
                note: "Still editable",
            });
            await assert.rejects(
                () =>
                    writeTransactionInTransaction(sql, "owner", {
                        action: "rule.save",
                        rule: {
                            ...rule,
                            id: fromPublicId("rule", createPublicId("rule")),
                            category: " Padded live category ",
                        },
                    }),
                /Choose an available category/,
            );
            await sql`update stash.transaction_category set name='Renamed dormant label' where name='Utilities'`;
            assert.equal(
                (
                    await sql`select category from stash.transaction_rule where id=${rule.id}`
                )[0].category,
                " Padded live category ",
            );

            await sql.unsafe(`
                create table stash.budget(id text primary key,"user" text,name text,direction text,currency text,amount numeric,frequency text,next_due date,deleted_at timestamptz);
                create table stash.employment(id text,"user" text,pay_currency text,deleted_at timestamptz);
                create table stash.liability(id text,"user" text,currency text,deleted_at timestamptz);
                create table stash.property(id text,"user" text,deleted_at timestamptz);
                create table stash.rental_income(id text,"user" text,property_id text,currency text,deleted_at timestamptz);
                create table stash.budget_assignment("user" text,source_key text,category text,merchant text,account_id text,funding_source_key text,priority text,updated_at timestamptz,primary key("user",source_key));
                create table stash.wealth_request("user" text,request_id uuid,command jsonb,result jsonb,created_at timestamptz default now(),primary key("user",request_id));
                insert into stash.budget values ('manual','owner','Manual','expense','AUD',10,'month','2026-10-12',null),('legacy','owner','Legacy','expense','AUD',10,'month','2026-10-12',null),('foreign','other','Foreign','expense','AUD',10,'month','2026-10-12',null);
                insert into stash.budget_assignment("user",source_key,category) values ('owner','budget:legacy','Old budget group'),('other','budget:foreign','Foreign budget group');
                insert into stash.employment values ('job','owner','AUD',null);
                insert into stash.liability values ('loan','owner','AUD',null);
                insert into stash.property values ('home','owner',null);
                insert into stash.rental_income values ('rent','owner','home','AUD',null);
            `);
            const assignment = {
                sourceKey: "budget:manual",
                category: "New live category",
                merchant: "",
                accountId: null,
                fundingSourceKey: null,
            };
            const budgetRun = (body: object, user = "owner") =>
                writeBudgetPlanInTransaction(
                    sql,
                    user,
                    budgetPlanCommandSchema.parse({
                        requestId: randomUUID(),
                        ...body,
                    }),
                );
            await budgetRun({
                action: "preferences.save",
                showCategoryTotals: true,
            });
            await budgetRun({ action: "preferences.save", showCents: false });
            await budgetRun({
                action: "preferences.save",
                visibleColumns: ["yearly"],
            });
            await budgetRun(
                { action: "preferences.save", showCents: true },
                "other",
            );
            const preferenceRows =
                await sql`select "user",show_category_totals,show_cents,visible_columns,revision from stash.budget_editor_state order by "user"`;
            assert.deepEqual(
                [...preferenceRows],
                [
                    {
                        user: "other",
                        show_category_totals: false,
                        show_cents: true,
                        visible_columns: ["monthly", "weekly"],
                        revision: "initial",
                    },
                    {
                        user: "owner",
                        show_category_totals: true,
                        show_cents: false,
                        visible_columns: ["yearly"],
                        revision: "initial",
                    },
                ],
                "preferences patch only the current owner and preserve omitted values and draft revision",
            );
            for (const category of [
                "New live category",
                "Old budget group",
                "Loan repayments",
                "Salary",
                "Rental income",
                "Uncategorised",
            ])
                await budgetRun({
                    action: "assignment.save",
                    assignment: { ...assignment, category },
                });
            for (const category of [
                "Invented",
                "Foreign budget group",
                "Other owner category",
                "Housing",
                "Archived",
            ])
                await assert.rejects(
                    () =>
                        budgetRun({
                            action: "assignment.save",
                            assignment: { ...assignment, category },
                        }),
                    /Choose an available category/,
                );
            await budgetRun({
                action: "items.save",
                expectedRevision: "initial",
                items: [
                    {
                        ...assignment,
                        category: "Old budget group",
                        priority: "flexible",
                    },
                ],
                categoryOrder: ["Old budget group"],
                itemOrder: ["budget:manual"],
            });
            const [{ revision }] =
                await sql`select revision from stash.budget_editor_state where "user"='owner'`;
            assert.deepEqual(
                (
                    await sql`select visible_columns from stash.budget_editor_state where "user"='owner'`
                )[0].visible_columns,
                ["yearly"],
                "older budget commands preserve saved column preferences",
            );
            assert.deepEqual(
                (
                    await sql`select show_category_totals,show_cents from stash.budget_editor_state where "user"='owner'`
                )[0],
                { show_category_totals: true, show_cents: false },
                "budget saves preserve display preferences",
            );
            await budgetRun({
                action: "items.save",
                expectedRevision: revision,
                visibleColumns: [],
                items: [],
                categoryOrder: ["Stale empty category"],
                itemOrder: [],
            });
            assert.deepEqual(
                (
                    await sql`select visible_columns from stash.budget_editor_state where "user"='owner'`
                )[0].visible_columns,
                [],
                "column preferences are saved with the budget, including hiding every optional column",
            );
            assert.deepEqual(
                (
                    await sql`select category_order from stash.budget_editor_state where "user"='owner'`
                )[0].category_order,
                [],
            );
            await sql`insert into stash.budget(id,"user",name,direction,currency) values ('last-in-group','owner','Last legacy item','expense','AUD')`;
            await sql`insert into stash.budget_assignment("user",source_key,category) values ('owner','budget:last-in-group','Last legacy group')`;
            const currentRevision = async () =>
                (
                    await sql`select revision from stash.budget_editor_state where "user"='owner'`
                )[0].revision;
            await budgetRun({
                action: "items.save",
                expectedRevision: await currentRevision(),
                deletedBudgetIds: ["last-in-group"],
                items: [],
                categoryOrder: ["Last legacy group"],
                itemOrder: [],
            });
            assert.deepEqual(
                (
                    await sql`select category_order from stash.budget_editor_state where "user"='owner'`
                )[0].category_order,
                [],
            );
            assert.ok(
                (
                    await sql`select deleted_at from stash.budget where id='last-in-group'`
                )[0].deleted_at,
            );
            const invalidItemRevision = await currentRevision();
            await assert.rejects(
                () =>
                    budgetRun({
                        action: "items.save",
                        expectedRevision: invalidItemRevision,
                        visibleColumns: ["yearly"],
                        items: [
                            {
                                ...assignment,
                                category: "Invented",
                                priority: "flexible",
                            },
                        ],
                        categoryOrder: ["Invented"],
                        itemOrder: [assignment.sourceKey],
                    }),
                /Choose an available category/,
            );
            assert.deepEqual(
                (
                    await sql`select visible_columns from stash.budget_editor_state where "user"='owner'`
                )[0].visible_columns,
                [],
                "failed budget saves cannot persist draft column changes",
            );
            const largeCatalogue = Array.from(
                { length: 150 },
                (_, i) => `Live ${i}`,
            );
            for (const name of largeCatalogue)
                await add(name, name, { parent: "housing" });
            await budgetRun({
                action: "items.save",
                expectedRevision: await currentRevision(),
                items: [],
                categoryOrder: largeCatalogue,
                itemOrder: [],
            });
            assert.equal(
                (
                    await sql`select cardinality(category_order) as count from stash.budget_editor_state where "user"='owner'`
                )[0].count,
                150,
            );
            await sql.savepoint(async (tx) => {
                await tx`update stash.budget_editor_state set category_order=array_fill('Limit'::text,ARRAY[${MAX_BUDGET_CATEGORY_ORDER}::int]) where "user"='owner'`;
                await assert.rejects(
                    () =>
                        tx.savepoint(async (nested) => {
                            await nested`update stash.budget_editor_state set category_order=array_fill('Over limit'::text,ARRAY[${MAX_BUDGET_CATEGORY_ORDER + 1}::int]) where "user"='owner'`;
                        }),
                    (error: unknown) =>
                        error instanceof postgres.PostgresError &&
                        error.code === "23514",
                );
                await assert.rejects(
                    () =>
                        tx.savepoint(async (nested) => {
                            await nested`update stash.budget_editor_state set item_order=array_fill('budget:id'::text,ARRAY[${MAX_BUDGET_ITEM_ORDER + 1}::int]) where "user"='owner'`;
                        }),
                    (error: unknown) =>
                        error instanceof postgres.PostgresError &&
                        error.code === "23514",
                );
            });
            await budgetRun(
                {
                    action: "items.save",
                    expectedRevision: "initial",
                    items: [
                        {
                            ...assignment,
                            sourceKey: "budget:new-manual",
                            category: "Uncategorised",
                            priority: "flexible",
                            budget: {
                                id: "new-manual",
                                name: "New manual",
                                direction: "expense",
                                currency: "AUD",
                                amount: 10,
                                frequency: "month",
                                nextDue: "2026-10-12",
                            },
                        },
                    ],
                    categoryOrder: ["Uncategorised"],
                    itemOrder: ["budget:new-manual"],
                },
                "no-feed",
            );
            await sql`insert into stash."user" values ('columns-default'),('columns-custom'),('columns-new')`;
            await sql`insert into stash.budget_editor_state("user",visible_columns) values ('columns-default',array['merchant','cadence','monthly','weekly','yearly','account','priority','status']),('columns-custom',array['monthly','account'])`;
            await sql.unsafe(
                await migration(
                    "20261012075359_budget_item_amount_columns.sql",
                ),
            );
            const newDefault = [
                "merchant",
                "amount",
                "cadence",
                "percent",
                "account",
                "priority",
                "status",
            ];
            assert.deepEqual(
                (
                    await sql`select visible_columns from stash.budget_editor_state where "user"='columns-default'`
                )[0].visible_columns,
                newDefault,
            );
            assert.deepEqual(
                (
                    await sql`select visible_columns from stash.budget_editor_state where "user"='columns-custom'`
                )[0].visible_columns,
                ["amount", "percent", "monthly", "account"],
            );
            await sql`insert into stash.budget_editor_state("user") values ('columns-new')`;
            assert.deepEqual(
                (
                    await sql`select visible_columns from stash.budget_editor_state where "user"='columns-new'`
                )[0].visible_columns,
                newDefault,
            );
            await budgetRun(
                {
                    action: "preferences.save",
                    visibleColumns: ["amount", "cadence", "percent", "weekly"],
                },
                "columns-new",
            );
            assert.deepEqual(
                (
                    await sql`select visible_columns from stash.budget_editor_state where "user"='columns-new'`
                )[0].visible_columns,
                ["amount", "cadence", "percent", "weekly"],
            );
            await assert.rejects(
                () =>
                    sql.savepoint(async (tx) => {
                        await tx`update stash.budget_editor_state set visible_columns=array['unknown'] where "user"='columns-new'`;
                    }),
                (error: unknown) =>
                    error instanceof postgres.PostgresError &&
                    error.code === "23514",
            );
            console.log(
                "Verified live category migration, exact labels, hierarchy, ownership, invoker grants, legacy updates, transaction writers and budget save boundaries in a disposable database.",
            );
            throw rollback;
        });
    } catch (error) {
        if (error !== rollback) throw error;
    } finally {
        await db.end();
    }
}
main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
});
