import type { DatabaseClient } from "@repo/database/drizzle/client";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const catalogue = vi.hoisted(() => vi.fn());
vi.mock("@repo/database/transactions/categories", () => ({
    readTransactionCategories: catalogue,
}));
const { renderCategoryIcon, readBudgetCategoryIcons } = await import(
    "./budget-category-icons"
);

describe("budget category icons", () => {
    it.each([
        ["IconCar", "car"],
        [" IconUmbrella ", "umbrella"],
        ["IconHomeFilled", "home-filled"],
    ])(
        "renders the installed %s component as a decorative SVG",
        (name, icon) => {
            const svg = renderToStaticMarkup(renderCategoryIcon(name, null));
            expect(svg).toContain(`tabler-icon-${icon}`);
            expect(svg).toContain('aria-hidden="true"');
            expect(svg).toContain('focusable="false"');
            expect(svg).toContain('width="18"');
        },
    );

    it.each([
        null,
        "",
        "   ",
        "IconNotAnInstalledIcon",
        "constructor",
        "__proto__",
        "createReactComponent",
        '<svg onload="alert(1)">',
    ])("omits an unset or unsupported icon: %s", (name) => {
        expect(renderCategoryIcon(name, null)).toBeNull();
    });

    it("renders icons from the same live catalogue as category selectors", async () => {
        catalogue.mockResolvedValue([
            { name: "Car", tablerIcon: "IconCar" },
            { name: "Insurance", tablerIcon: "IconUmbrella" },
            { name: "Workshop", tablerIcon: null, icon: "🔧" },
            { name: "Missing", tablerIcon: null },
            { name: "Invalid", tablerIcon: "not-an-icon" },
        ]);
        const db = {} as DatabaseClient;
        const icons = await readBudgetCategoryIcons("owner", undefined, db);
        expect(catalogue).toHaveBeenCalledWith("owner", db, undefined);
        expect(Object.keys(icons)).toEqual(["Car", "Insurance", "Workshop"]);
        expect(renderToStaticMarkup(icons.Workshop.icon)).toBe(
            '<span aria-hidden="true">🔧</span>',
        );
        expect(renderToStaticMarkup(icons.Car.icon)).toContain(
            "tabler-icon-car",
        );
    });
});
