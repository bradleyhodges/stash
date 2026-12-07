import { describe, expect, it } from "vitest";

import { money } from "./format";

describe("financial amount display", () => {
    it("keeps unknown feed currencies and missing amounts unavailable", () => {
        expect(money(0, "UNKNOWN")).toBe("Not available");
        expect(money(null, "AUD")).toBe("Not available");
        expect(money(undefined)).toBe("Not available");
        expect(money(Number.NaN, "AUD")).toBe("Not available");
        expect(money(Number.POSITIVE_INFINITY, "AUD")).toBe("Not available");
    });
    it("retains legitimate zero balances and currency precision", () => {
        expect(money(0, "AUD")).toBe("$0.00");
        expect(money(50, "JPY")).not.toContain(".00");
    });

    it("preserves native precision and signs across currency and display modes", () => {
        // Revisit each code and precision so both new and reused instances are exercised
        for (const currency of ["aud", "USD", "JPY", "KWD", "XYZ"]) {
            for (const amount of [-0, 1234.625, -49.125]) {
                for (const noDecimals of [true, false]) {
                    const expected = new Intl.NumberFormat("en-AU", {
                        style: "currency",
                        currency,
                        maximumFractionDigits: noDecimals ? 0 : undefined,
                    }).format(amount);

                    expect(money(amount, currency, noDecimals)).toBe(expected);
                    expect(
                        money(amount, currency.toUpperCase(), noDecimals),
                    ).toBe(expected);
                }
            }
        }

        expect(money(1234.625, true)).toBe(money(1234.625, "AUD", true));
        expect(money(1234.625, false)).toBe(money(1234.625, "AUD"));
    });
});
