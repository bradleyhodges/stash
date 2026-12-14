import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";
import { createPublicId, fromPublicId } from "@repo/shared/records/identifiers";
import {
    type CategoryCommand,
    categoryCommand,
} from "@repo/shared/transactions/categories";
import pg from "pg";
import { requireBudgetCategories } from "../budget/category-validation";
import { migrateDatabase } from "../scripts/migrations.mjs";
import {
    closeDatabase,
    inTransaction,
    requireRow,
    transactionClient,
} from "../transaction";
import {
    readCategorySettings,
    writeCategorySettings,
} from "../transactions/category-settings";

/** Exercises real imports and all writers on a migrated, disposable local database. */
test("presets, custom choices, Redbark links and history share an owner catalogue", async () => {
    const originalUrl = process.env.DATABASE_URL;
    assert.ok(originalUrl, "A local DATABASE_URL is required.");
    const url = new URL(originalUrl);
    assert.ok(["localhost", "127.0.0.1"].includes(url.hostname));
    const admin = new pg.Client({ connectionString: url.href });
    const name = `stash_category_test_${randomBytes(8).toString("hex")}`;
    await admin.connect();
    await admin.query(`create database "${name}"`);
    url.pathname = `/${name}`;
    const db = new pg.Client({ connectionString: url.href });

    try {
        process.env.DATABASE_URL = url.href;
        process.env.STASH_ENCRYPTION_KEY = randomBytes(32).toString("hex");
        await db.connect();
        await migrateDatabase(db);
        // Initialise server clients only after selecting the disposable database and its own key
        const { readTransactionCategoryCatalogue } = await import(
            "../transactions/categories"
        );
        const { readCashFlow } = await import("../transactions/insights");
        const { writeTransaction } = await import("../transactions/write");
        const sql = transactionClient();
        await sql`insert into stash."user"(id,email,username) values
            ('owner','owner@example.invalid','owner'), ('other','other@example.invalid','other')`;
        /** Apply the same command parsing and public identifier conversion as the API. */
        const save = (command: CategoryCommand) =>
            writeCategorySettings("owner", categoryCommand.parse(command));
        const group = {
            action: "save",
            parentId: null,
            name: "Projects",
            colour: "#123456",
            icon: null,
            tablerIcon: null,
        } as const;
        const groups = await save(group);
        const parentId = requireRow(
            groups.filter((row) => row.name === "Projects"),
        ).id;
        const item = {
            ...group,
            name: "New supplies",
            parentId,
            tablerIcon: "IconTool",
        };
        const created = await save(item);
        const id = requireRow(
            created
                .flatMap((row) => row.categories)
                .filter((row) => row.name === item.name),
        ).id;

        // The same owner can use both local and preset choices without a connection
        await inTransaction((tx) =>
            requireBudgetCategories(tx, "owner", ["Business", item.name]),
        );
        await assert.rejects(
            inTransaction((tx) =>
                requireBudgetCategories(tx, "other", [item.name]),
            ),
            /available category/,
        );
        await assert.rejects(
            save({ ...item, name: "🧰 NEW   supplies" }),
            /already exists/,
        );
        await assert.rejects(
            save({ ...item, parentId: id }),
            /available category/,
        );
        await assert.rejects(
            save({
                ...item,
                parentId: (await readCategorySettings("other"))[0].id,
            }),
            /no longer available/,
        );
        const rule = {
            id: fromPublicId("rule", createPublicId("rule")),
            name: "Workshop",
            pattern: "wood",
            category: item.name,
            direction: "expense",
            isTransfer: false,
            enabled: true,
        } as const;
        await writeTransaction("owner", { action: "rule.save", rule });
        await sql`insert into stash.budget_assignment ("user",source_key,category) values ('owner','budget:one',${item.name})`;

        // The transaction arrives before the category, which in turn precedes its group
        await sql`insert into stash.user_redbark("user",remote_id) values ('owner','source')`;
        /** Feed a provider document through the normal Redbark resource projector. */
        const resource = async (
            kind: string,
            remote: string,
            payload: Record<
                string,
                | string
                | null
                | boolean
                | number
                | { amount: number; currency: string }
            >,
        ) => {
            await sql`insert into stash.redbark_resource(source_account_id,kind,scope_id,resource_id,payload,seen_cycle)
                values ('source',${kind},${kind === "transaction" ? "acct_1" : ""},${remote},${sql.json({ ...payload, id: remote })},gen_random_uuid())
                on conflict (source_account_id,kind,scope_id,resource_id) do update set payload=excluded.payload`;
        };
        await resource("account_item", "acct_1", {
            category: "banking",
            name: "Fixture",
            currency: "AUD",
            livemode: true,
        });
        const payment = {
            object: "transaction",
            account: "acct_1",
            date: "2026-12-01",
            status: "posted",
            category: "cat_supplies",
            provider_category: "BANK_DIFFERENT_CODE",
            description: "Hardware",
            amount: { amount: -3000, currency: "AUD" },
        };
        await resource("transaction", "txn_1", payment);
        await resource("transaction", "txn_2", { ...payment, category: null });
        const remote = {
            object: "category",
            name: "🧰 NEW supplies",
            parent: "cat_diy",
            archived: false,
            position: 1,
        };
        await resource("category", "cat_supplies", remote);
        await resource("category", "cat_diy", {
            ...remote,
            name: "DIY",
            parent: null,
        });
        await resource("category", "cat_duplicate", {
            ...remote,
            name: "New supplies",
        });
        await resource("category", "cat_extra", {
            ...remote,
            name: "Materials",
        });
        await resource("category", "cat_hidden", {
            ...remote,
            name: "Hidden",
            archived: true,
        });
        const catalogue = await readTransactionCategoryCatalogue("owner");
        assert.equal(catalogue.categories.length, 32);
        assert.ok(
            catalogue.categories.some(
                (row) => row.name === "Materials" && row.group === "DIY",
            ),
        );
        assert.equal(
            catalogue.rows.filter(
                (row) => row.categoryId === fromPublicId("category", id),
            ).length,
            2,
        );
        /** Read the same two imported payments after each change to their category. */
        const flow = () =>
            readCashFlow("owner", {
                account: "",
                search: "",
                from: "2026-12-01",
                to: "2026-12-02",
            });
        assert.deepEqual(
            (await flow()).categories.map((row) => row.name).sort(),
            ["New supplies", "Uncategorised"],
        );

        const transaction = requireRow(
            await sql<
                { id: string; account_id: string; user_redbark_id: string }[]
            >`
            select id,account_id,user_redbark_id from stash.redbark_transaction where remote_id='txn_2'`,
        );
        await writeTransaction("owner", {
            action: "annotate",
            transactionId: transaction.id,
            connectionId: transaction.user_redbark_id,
            accountId: transaction.account_id,
            category: item.name,
            note: "Keep",
            isTransfer: false,
        });
        await save({
            ...item,
            id,
            name: "Workshop",
            icon: "🔧",
            tablerIcon: null,
        });
        await resource("category", "cat_supplies", remote);
        const moved = await save({
            action: "move",
            id,
            parentId: groups[0].id,
            index: 0,
        });
        assert.equal(moved[0].categories[0].icon, "🔧");
        assert.equal(moved[0].categories[0].name, "Workshop");
        assert.equal((await flow()).categories[0].amount, 60);
        assert.equal(
            (await sql`select category from stash.transaction_rule`)[0]
                .category,
            "Workshop",
        );

        // A deliberate merge must update all references, including later reimports
        await assert.rejects(save({ action: "delete", id }), /in use/);
        const target = requireRow(
            moved
                .flatMap((row) => row.categories)
                .filter((row) => row.name === "Business"),
        );
        await save({
            action: "link",
            sourceId: requireRow(
                moved[0].categories[0].sources.filter(
                    (source) => source.name === "🧰 NEW supplies",
                ),
            ).id,
            categoryId: target.id,
        });
        await save({ action: "delete", id, replacementId: target.id });
        await save({ action: "delete", id: parentId });
        await resource("category", "cat_supplies", remote);
        await resource("category", "cat_duplicate", {
            ...remote,
            name: "New supplies",
        });
        const linked =
            await sql`select r.remote_id,c.name from stash.redbark_category r
            left join stash.category c on c.id=r.stash_category_id
            where r.remote_id in ('cat_supplies','cat_duplicate') order by r.remote_id`;
        assert.deepEqual(
            linked.map((row) => [row.remote_id, row.name]),
            [
                ["cat_duplicate", "Business"],
                ["cat_supplies", "Business"],
            ],
        );
        assert.deepEqual(
            (await flow()).categories.map(({ name, amount }) => [name, amount]),
            [["Business", 60]],
        );

        // Archived source labels remain useful for historical transactions without entering the picker
        await resource("category", "cat_transfer", {
            ...remote,
            name: "Transfers",
            archived: true,
        });
        await resource("transaction", "txn_3", {
            ...payment,
            category: "cat_hidden",
        });
        await resource("transaction", "txn_4", {
            ...payment,
            category: "cat_transfer",
        });
        const historical = await readTransactionCategoryCatalogue("owner");
        assert.ok(
            historical.rows.some(
                (row) => row.categoryId === null && row.isTransfer,
            ),
        );
        assert.deepEqual(
            (await flow()).categories.map(({ name, amount }) => [name, amount]),
            [
                ["Business", 60],
                ["Hidden", 30],
            ],
        );

        // A root item is selectable on its own until a later page supplies children
        await resource("category", "cat_root", {
            ...remote,
            name: "Root item",
            parent: null,
        });
        const standalone = await readTransactionCategoryCatalogue("owner");
        assert.ok(
            standalone.categories.some((row) => row.name === "Root item"),
        );
        await resource("category", "cat_child", {
            ...remote,
            name: "Child item",
            parent: "cat_root",
        });
        const nested = await readTransactionCategoryCatalogue("owner");
        assert.ok(
            nested.categories.some(
                (row) => row.name === "Child item" && row.group === "Root item",
            ),
        );
        assert.ok(!nested.categories.some((row) => row.name === "Root item"));
        assert.equal(
            (await sql`select category from stash.budget_assignment`)[0]
                .category,
            "Business",
        );
        assert.equal(
            (await sql`select category from stash.transaction_rule`)[0]
                .category,
            "Business",
        );
        const [annotation] =
            await sql`select category,note from stash.transaction_annotation`;
        assert.deepEqual(annotation, { category: "Business", note: "Keep" });
    } finally {
        await closeDatabase();
        process.env.DATABASE_URL = originalUrl;
        await db.end();
        await admin.query(`drop database "${name}" with (force)`);
        await admin.end();
    }
});
