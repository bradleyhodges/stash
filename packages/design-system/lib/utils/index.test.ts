import { expect, it, vi } from "vitest";
import { cn, resolveVariant } from "./index";

vi.mock("react", () => {
    throw new Error("Shared utilities must not load React contexts");
});

it("merges classes without evaluating client-only modules", () => {
    expect(cn("p-1", "p-2")).toBe("p-2");
});

it("falls back for variant names outside the configured entries", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const variants = { base: "text-sm", large: "text-lg" };

    try {
        expect(resolveVariant(variants, "large", "base")).toBe("text-lg");
        expect(resolveVariant(variants, "toString", "base")).toBe("text-sm");
    } finally {
        warn.mockRestore();
    }
});
