import type { SupabaseClient } from "@repo/database/server";
import { describe, expect, it, vi } from "vitest";
import { filterAccounts } from "./account-view";

vi.mock("server-only", () => ({}));
vi.mock("@repo/database/server", () => ({
    createSupabaseServiceClient: vi.fn(),
}));
const { readBankAccounts } = await import("@repo/database/wealth/accounts");
const card = "01M4QMYT73B7FANB0FQAXJ26CM";

function client(nickname: string | null) {
    const query = {
        select: vi.fn((_columns: string) => query),
        eq: vi.fn(() => query),
        is: vi.fn(() => query),
        order: vi.fn(() => query),
        range: vi.fn(() => query),
        abortSignal: vi.fn(async () => ({
            error: null,
            data: [
                {
                    id: card,
                    name: "Westpac Qantas Altitude Black Credit Card",
                    nickname,
                    currency: "AUD",
                    type: "credit",
                    institution_name: "Westpac",
                    account_number: "xx1234",
                    redbark_balance: null,
                },
            ],
        })),
    };
    return { db: { from: () => query } as unknown as SupabaseClient, query };
}

describe("account display names", () => {
    it("resolves one account without dropping either ownership condition", async () => {
        const fixture = client("Credit Card");
        const accounts = await readBankAccounts("owner", fixture.db, card);
        expect(accounts[0].href).toBe(`/accounts/account_${card}`);
        expect(fixture.query.eq).toHaveBeenCalledWith("id", card);
        expect(fixture.query.eq).toHaveBeenCalledWith("user", "owner");
        expect(fixture.query.eq).toHaveBeenCalledWith(
            "user_redbark.user",
            "owner",
        );
    });
    it("uses the nickname for shared account data while keeping the bank name searchable", async () => {
        const fixture = client("Credit Card");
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
        expect(fixture.query.select.mock.calls[0][0]).toContain("nickname");
    });
    it("restores the imported name when the nickname is cleared", async () => {
        const accounts = await readBankAccounts("owner", client(null).db);
        expect(accounts[0].name).toBe(
            "Westpac Qantas Altitude Black Credit Card",
        );
    });
});
