import {
    closeNativeFixtures,
    nativeTableFixture,
} from "@repo/database/tests/native-table-fixture";
import { afterEach, describe, expect, it, vi } from "vitest";

import { filterAccounts } from "./account-view";

vi.mock("server-only", () => ({}));
vi.mock("@repo/database/server", () => ({
    createDatabaseClient: vi.fn(),
}));
const { readBankAccounts } = await import("@repo/database/wealth/accounts");
const card = "01M4QMYT73B7FANB0FQAXJ26CM";

async function client(nickname: string | null) {
    return nativeTableFixture({
        redbark_account: [
            {
                id: card,
                user: "owner",
                user_redbark_id: "connection",
                user_redbark: { user: "owner" },
                deleted_at: null,
                name: "Westpac Qantas Altitude Black Credit Card",
                nickname,
                currency: "AUD",
                type: "credit",
                institution_name: "Westpac",
                account_number: "xx1234",
            },
        ],
    });
}

describe("account display names", () => {
    it("resolves one account without dropping either ownership condition", async () => {
        const fixture = await client("Credit Card");
        const accounts = await readBankAccounts("owner", fixture.db, card);
        expect(accounts[0].href).toBe(`/accounts/account_${card}`);
        expect(fixture.calls[0].params).toContain(card);
        expect(
            fixture.calls[0].params.filter((value) => value === "owner"),
        ).toHaveLength(2);
    });
    it("uses the nickname for shared account data while keeping the bank name searchable", async () => {
        const fixture = await client("Credit Card");
        const accounts = await readBankAccounts("owner", fixture.db);
        expect(accounts[0]).toMatchObject({
            name: "Credit Card",
            nickname: "Credit Card",
            bankName: "Westpac Qantas Altitude Black Credit Card",
        });
        expect(filterAccounts(accounts, "altitude", "all", "")).toHaveLength(1);
        expect(filterAccounts(accounts, "credit card", "all", "")).toHaveLength(
            1,
        );
        expect(fixture.calls[0].sql).toContain("nickname");
    });
    it("restores the imported name when the nickname is cleared", async () => {
        const accounts = await readBankAccounts(
            "owner",
            (await client(null)).db,
        );
        expect(accounts[0].name).toBe(
            "Westpac Qantas Altitude Black Credit Card",
        );
    });
});

afterEach(closeNativeFixtures);
