import assert from "node:assert/strict";
import { test } from "node:test";

import { currencyMinorUnitFactor } from "../budget-matching/currency";

test("bill matching retains Intl currency precision and rejects unknown codes", () => {
    assert.equal(currencyMinorUnitFactor("AUD"), 100);
    assert.equal(currencyMinorUnitFactor("aud"), 100);
    assert.equal(currencyMinorUnitFactor("JPY"), 1);
    assert.equal(currencyMinorUnitFactor("KWD"), 1000);
    assert.equal(currencyMinorUnitFactor("ZZZ"), undefined);
    assert.equal(currencyMinorUnitFactor(""), undefined);
    assert.equal(currencyMinorUnitFactor(null), undefined);
    for (const code of Intl.supportedValuesOf("currency")) {
        const expected =
            10 **
            (new Intl.NumberFormat("en", {
                style: "currency",
                currency: code,
            }).resolvedOptions().maximumFractionDigits ?? 2);
        assert.equal(currencyMinorUnitFactor(code), expected, code);
        assert.equal(currencyMinorUnitFactor(code), expected, `${code} cached`);
    }
});
