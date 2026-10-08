import { describe, expect, it } from "vitest";

import { filterAccounts } from "./account-search";

const activeDirectoryAccount = {
    id: "activeDirectory-S-1-5-21-517",
    username: "adm_BHodges",
    displayName: "Admin Bradley Hodges",
};
const debtrakAccount = {
    id: "debtrakAUS-1949",
    username: ["1949", "BHodges"],
    displayName: "Bradley Hodges",
};
const accounts = [activeDirectoryAccount, debtrakAccount];

describe("filterAccounts", () => {
    it("returns every account for an empty query", () => {
        expect(filterAccounts(accounts, "   ")).toEqual(accounts);
    });

    it.each([
        ["S-1-5-21", [activeDirectoryAccount]],
        ["ADM_BHODGES", [activeDirectoryAccount]],
        ["1949", [debtrakAccount]],
        ["bradley hodges", accounts],
    ])(
        "matches %s against searchable account identity fields",
        (query, expected) => {
            expect(filterAccounts(accounts, query)).toEqual(expected);
        },
    );

    it("trims the query and returns an empty list when nothing matches", () => {
        expect(filterAccounts(accounts, "  missing account  ")).toEqual([]);
    });
});
