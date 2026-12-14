import assert from "node:assert/strict";
import { afterEach, test } from "node:test";

import {
    closeNativeFixtures,
    nativeTableFixture,
} from "./native-table-fixture";

afterEach(closeNativeFixtures);

import { budgetItemsSaveSchema } from "@repo/shared/budget/editor-schemas";
import {
    MAX_BUDGET_CATEGORY_ORDER,
    MAX_BUDGET_ITEM_ORDER,
} from "@repo/shared/transactions/category-limits";
import { readTransactionCategories } from "../transactions/categories";

test("pages the owner's complete catalogue and excludes groups and foreign rows", async () => {
    const group = {
        id: "group",
        name: "Food",
        user: "owner",
        position: 0,
        colour: "#abc",
    };
    const fixture = await nativeTableFixture({
        category: [
            group,
            ...Array.from({ length: 501 }, (_, position) => ({
                id: String(position),
                user: "owner",
                parent_id: group.id,
                name: `Category ${position}`,
                position,
            })),
            {
                id: "other-group",
                user: "other",
                name: "Foreign group",
                position: 0,
            },
            {
                id: "other",
                name: "Private",
                user: "other",
                parent_id: "other-group",
            },
            {
                id: "missing",
                name: "Orphan",
                user: "owner",
                parent_id: "absent",
            },
        ],
    });
    const categories = await readTransactionCategories("owner", fixture.db);

    assert.equal(categories.length, 501);
    assert.equal(fixture.calls.length, 2);
    assert.equal(categories[0].group, "Food");
    assert.equal(categories[0].colour, "#abc");
    assert.equal(categories.at(-1)?.name, "Category 500");
});

test("never reintroduces removed presets and surfaces catalogue failures", async () => {
    const empty = await nativeTableFixture();
    assert.deepEqual(await readTransactionCategories("owner", empty.db), []);

    const failed = await nativeTableFixture({}, "category");
    await assert.rejects(
        readTransactionCategories("owner", failed.db),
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
