import type { Tables } from "@repo/database/types/supabase";
import { wealthStateSchema } from "@repo/database/wealth/schemas";
import { describe, expect, it, vi } from "vitest";
import type { BankAccount } from "./types";

vi.mock("server-only", () => ({}));
vi.mock("@repo/database/server", () => ({
    createSupabaseServiceClient: vi.fn(),
}));
const { liabilityDto } = await import("@repo/database/wealth/read");

const row: Tables<"liability"> = {
    id: "01M4QMYT73B7FANB0FQAXJ26CM",
    user: "owner",
    name: "Mortgage",
    type: "loan",
    currency: "AUD",
    linked_account: "01M4QMYT73B7FANB0FQAXJ26CN",
    balance_source: "bank",
    start_balance: 100,
    current_balance: 90,
    credit_minimum_percentage: null,
    credit_minimum_floor: null,
    interest_rate_annum: 6,
    interest_freq: 12,
    min_payment_amount: 10,
    min_payment_freq: "month",
    next_payment_date: null,
    start_date: null,
    end_date: null,
    repayment_type: null,
    rate_type: null,
    synced_fields: [],
    accelarated_payment_rate: 0,
    created_at: "2026-10-10",
    modified_at: null,
    deleted_at: null,
    wealth_type: "mortgage",
    wealth_frequency: "month",
    wealth_interest_rate: null,
    wealth_minimum_payment: null,
    wealth_start_balance: null,
};
const account: BankAccount = {
    id: "01M4QMYT73B7FANB0FQAXJ26CN",
    name: "Loan account",
    number: null,
    type: "loan",
    currency: "AUD",
    balance: -90,
    institution: "Example bank",
    institutionLogo: "https://bank.example/logo.png",
    freshness: null,
    observedAt: null,
};

describe("linked loan bank logos", () => {
    it.each(["bank", "manual"])(
        "includes the linked account logo with %s balance tracking",
        (balance_source) => {
            const loan = liabilityDto({ ...row, balance_source }, [
                {
                    ...account,
                    id: "unrelated",
                    institutionLogo: "https://other.example/logo.png",
                },
                account,
            ]);
            expect(loan.bankLogo).toBe(account.institutionLogo);
            // Response validation must retain the field for the main wealth API as well as loan options.
            expect(
                wealthStateSchema.shape.liabilities.parse([loan])[0].bankLogo,
            ).toBe(account.institutionLogo);
        },
    );
    it("returns null for unlinked, unavailable or logo-less accounts", () => {
        expect(
            liabilityDto({ ...row, linked_account: null }, [account]).bankLogo,
        ).toBeNull();
        expect(
            liabilityDto(row, [{ ...account, id: "unrelated" }]).bankLogo,
        ).toBeNull();
        expect(
            liabilityDto(row, [{ ...account, institutionLogo: null }]).bankLogo,
        ).toBeNull();
    });
});
