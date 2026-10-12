import assert from "node:assert/strict";
import { test } from "node:test";
import { createClient } from "@supabase/supabase-js";
import { budgetItemsSaveSchema } from "../budget/editor-schemas";
import { readTransactionCategories } from "../transactions/categories";
import {
    MAX_BUDGET_CATEGORY_ORDER,
    MAX_BUDGET_ITEM_ORDER,
} from "../transactions/category-limits";
import type { Database } from "../types/supabase";

type Row = Pick<
    Database["public"]["Tables"]["redbark_category"]["Row"],
    | "id"
    | "user_redbark_id"
    | "name"
    | "parent_id"
    | "source_parent_id"
    | "position"
    | "color"
    | "icon"
    | "tabler_icon"
    | "archived"
    | "changed_at"
    | "deleted_at"
> & { user_redbark: { user: string } };
const row = (id: string, name: string, extra: Partial<Row> = {}): Row => ({
    id,
    name,
    user_redbark_id: "connection",
    parent_id: null,
    source_parent_id: null,
    position: 0,
    color: null,
    icon: null,
    tabler_icon: null,
    archived: false,
    changed_at: "2026-10-12T00:00:00Z",
    deleted_at: null,
    user_redbark: { user: "owner" },
    ...extra,
});
function client(rows: Row[], error = false) {
    const calls: URL[] = [];
    const db = createClient<Database>("https://example.invalid", "test-key", {
        global: {
            fetch: async (input, init) => {
                const url = new URL(String(input));
                calls.push(url);
                assert.match(
                    url.searchParams.get("select") ?? "",
                    /!inner\(user\)/,
                );
                assert.equal(url.searchParams.get("deleted_at"), "is.null");
                assert.equal(
                    url.searchParams.get("order"),
                    "changed_at.desc,user_redbark_id.asc,id.asc",
                );
                assert.ok(init?.signal);
                if (error)
                    return new Response(
                        JSON.stringify({
                            code: "XX000",
                            message: "Fixture error",
                        }),
                        { status: 400 },
                    );
                const owner = url.searchParams
                    .get("user_redbark.user")
                    ?.slice(3);
                const selected = rows
                    .filter(
                        (r) => r.user_redbark.user === owner && !r.deleted_at,
                    )
                    .sort(
                        (a, b) =>
                            b.changed_at.localeCompare(a.changed_at) ||
                            a.user_redbark_id.localeCompare(
                                b.user_redbark_id,
                            ) ||
                            a.id.localeCompare(b.id),
                    );
                const start = Number(url.searchParams.get("offset"));
                const size = Number(url.searchParams.get("limit"));
                return new Response(
                    JSON.stringify(selected.slice(start, start + size)),
                    {
                        status: 200,
                        headers: { "Content-Type": "application/json" },
                    },
                );
            },
        },
    });
    return { db, calls };
}

test("reads every page before resolving parents and keeps exact labels without inherited Tabler icons", async () => {
    const fixture = client([
        row("group", "Food", {
            changed_at: "2020-01-01T00:00:00Z",
            tabler_icon: "IconBowl",
            color: "#abc",
            position: 4,
        }),
        ...Array.from({ length: 501 }, (_, i) =>
            row(`leaf-${String(i).padStart(3, "0")}`, `Category ${i}`, {
                parent_id: "group",
                position: i,
            }),
        ),
        row("padded", " Padded label ", {
            parent_id: "group",
            tabler_icon: "IconCar",
            position: 502,
        }),
    ]);
    const categories = await readTransactionCategories("owner", fixture.db);
    assert.equal(categories.length, 502);
    assert.equal(fixture.calls.length, 2);
    assert.equal(categories[0].group, "Food");
    assert.equal(categories[0].colour, "#abc");
    assert.equal(categories[0].tablerIcon, null);
    assert.equal(categories.at(-1)?.name, " Padded label ");
    assert.equal(categories.at(-1)?.tablerIcon, "IconCar");
});

test("excludes foreign, archived, deleted and malformed trees and deduplicates newest exact names", async () => {
    const fixture = client([
        row("root", "Old group", { user_redbark_id: "old", position: 2 }),
        row("leaf", "Duplicate", {
            user_redbark_id: "old",
            parent_id: "root",
            tabler_icon: "IconOld",
            changed_at: "2026-10-01T00:00:00Z",
        }),
        row("root", "Current group", { position: 1 }),
        row("leaf", "Duplicate", { parent_id: "root", tabler_icon: "IconCar" }),
        row("standalone", "Standalone"),
        row("foreign", "Foreign", { user_redbark: { user: "other" } }),
        row("deleted", "Deleted", { deleted_at: "2026-10-01" }),
        row("archived", "Archived", { archived: true }),
        row("archived-child", "Archived parent child", {
            parent_id: "archived",
        }),
        row("deleted-child", "Deleted parent child", { parent_id: "deleted" }),
        row("missing", "Unresolved", { source_parent_id: "unobserved" }),
        row("cycle-a", "Cycle A", { parent_id: "cycle-b" }),
        row("cycle-b", "Cycle B", { parent_id: "cycle-a" }),
        row("cycle-leaf", "Cyclic ancestry", { parent_id: "cycle-a" }),
        row("blank", " "),
        row("blank-child", "Unnamed parent", { parent_id: "blank" }),
        row("nested", "Nested group", { parent_id: "root" }),
        row("nested-leaf", "Nested child", { parent_id: "nested" }),
        row("wrong-connection", "Foreign parent", { parent_id: "old-only" }),
        row("old-only", "Other connection parent", {
            user_redbark_id: "old",
            archived: true,
        }),
    ]);
    const categories = await readTransactionCategories("owner", fixture.db);
    assert.deepEqual(
        categories.map((c) => c.name),
        ["Standalone", "Duplicate", "Nested child"],
    );
    const duplicate = categories.find((c) => c.name === "Duplicate");
    assert.equal(duplicate?.id, JSON.stringify(["connection", "leaf"]));
    assert.equal(duplicate?.group, "Current group");
    assert.equal(duplicate?.tablerIcon, "IconCar");
});

test("returns an empty live catalogue and surfaces failures without a static fallback", async () => {
    assert.deepEqual(
        await readTransactionCategories("owner", client([]).db),
        [],
    );
    await assert.rejects(
        () => readTransactionCategories("owner", client([], true).db),
        /database_XX000/,
    );
});

test("budget order supports the complete bounded catalogue plus existing groups", () => {
    const command = {
        action: "items.save",
        requestId: "12345678-1234-4234-8234-123456789012",
        expectedRevision: "initial",
        items: [],
        categoryOrder: Array.from(
            { length: MAX_BUDGET_CATEGORY_ORDER },
            (_, i) => `Category ${i}`,
        ),
        itemOrder: [],
    };
    assert.equal(budgetItemsSaveSchema.safeParse(command).success, true);
    assert.equal(
        budgetItemsSaveSchema.safeParse({
            ...command,
            categoryOrder: [...command.categoryOrder, "Over limit"],
        }).success,
        false,
    );
    assert.equal(
        budgetItemsSaveSchema.safeParse({
            ...command,
            itemOrder: Array.from(
                { length: MAX_BUDGET_ITEM_ORDER + 1 },
                (_, i) => `budget:${i}`,
            ),
        }).success,
        false,
    );
});
