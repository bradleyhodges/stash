import { expect, it } from "vitest";

import { fromMinorUnits } from "./money";

it("converts cached integer minor units for two, zero and three decimal currencies", () => {
    expect(fromMinorUnits(-2399, "aud")).toBe(-23.99);
    expect(fromMinorUnits(2399, "JPY")).toBe(2399);
    expect(fromMinorUnits(2399, "BHD")).toBe(2.399);
});
it("does not invent an amount for missing currency, balance or unsafe values", () => {
    expect(fromMinorUnits(null, "AUD")).toBeNull();
    expect(fromMinorUnits(100, "XXX")).toBeNull();
    expect(fromMinorUnits(100, null)).toBeNull();
    expect(fromMinorUnits(Number.MAX_SAFE_INTEGER + 1, "AUD")).toBeNull();
});
