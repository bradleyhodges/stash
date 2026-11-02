import { describe, expect, it } from "vitest";

import { money } from "./format";

describe("financial amount display", () => {
    it("keeps unknown feed currencies and missing amounts unavailable", () => {
        expect(money(0, "UNKNOWN")).toBe("Not available");
        expect(money(null, "AUD")).toBe("Not available");
        expect(money(Number.NaN, "AUD")).toBe("Not available");
    });
    it("retains legitimate zero balances and currency precision", () => {
        expect(money(0, "AUD")).toBe("$0.00");
        expect(money(50, "JPY")).not.toContain(".00");
    });
});
