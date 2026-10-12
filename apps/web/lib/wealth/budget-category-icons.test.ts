import type { SupabaseClient } from "@repo/database/server";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@repo/database/server", () => ({
    createSupabaseServiceClient: vi.fn(),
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
            const svg = renderToStaticMarkup(renderCategoryIcon(name));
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
        expect(renderCategoryIcon(name)).toBeNull();
    });

    it("scopes the catalogue to the owner and omits unavailable categories", async () => {
        const rows = [
            { name: "Car", tabler_icon: "IconCar" },
            { name: "Insurance", tabler_icon: "IconUmbrella" },
            { name: "Missing", tabler_icon: null },
            { name: "Invalid", tabler_icon: "not-an-icon" },
            { name: "Archived", tabler_icon: "IconCar", archived: true },
            {
                name: "Deleted",
                tabler_icon: "IconCar",
                deleted_at: "2026-10-01",
            },
            {
                name: "Other owner",
                tabler_icon: "IconCar",
                owner: "someone-else",
            },
            { name: "Car", tabler_icon: "IconBike" },
        ].map((row) => ({
            archived: false,
            deleted_at: null,
            "user_redbark.user": row.owner ?? "owner",
            ...row,
        }));
        let filtered = rows;
        const query = {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn((column: "user_redbark.user", value: string) => {
                filtered = filtered.filter((row) => row[column] === value);
                return query;
            }),
            is: vi.fn((column: "deleted_at", value: null) => {
                filtered = filtered.filter((row) => row[column] === value);
                return query;
            }),
            order: vi.fn().mockReturnThis(),
            range: vi.fn().mockReturnThis(),
            abortSignal: vi.fn(async () => ({ data: filtered, error: null })),
        };
        const db = { from: vi.fn(() => query) };
        const icons = await readBudgetCategoryIcons(
            "owner",
            undefined,
            db as unknown as SupabaseClient,
        );
        expect(db.from).toHaveBeenCalledWith("redbark_category");
        expect(query.select).toHaveBeenCalledWith(
            expect.stringContaining("!inner(user)"),
        );
        expect(query.eq).toHaveBeenCalledWith("user_redbark.user", "owner");
        expect(Object.keys(icons)).toEqual(["Car", "Insurance"]);
        expect(renderToStaticMarkup(icons.Car)).toContain("tabler-icon-car");
    });
});
