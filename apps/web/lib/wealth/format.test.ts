import { expect, it } from "vitest";
import { money } from "./format";

it("preserves currency precision and unknown balances", () => {
    expect(money(1.001, "KWD")).toContain("1.001");
    expect(money(1.2345, "CLF")).toContain("1.2345");
    expect(money(123, "JPY")).not.toContain(".00");
    expect(money(null)).toBe("Not available");
    expect(money(10.01, "AUD")).toBe("$10.01");
});
