import { DomainError } from "@repo/database/query";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const mocks = vi.hoisted(() => ({
    state: vi.fn(),
    receipts: vi.fn(),
    write: vi.fn(),
    report: vi.fn(),
}));
vi.mock("@repo/database/income/read", () => ({ readIncomeState: mocks.state }));
vi.mock("@repo/database/income/receipts", () => ({
    readIncomeReceipts: mocks.receipts,
}));
vi.mock("@repo/database/income/write", () => ({ writeIncome: mocks.write }));
vi.mock("../wealth/server", () => ({ reportWealthFailure: mocks.report }));
const { executeIncomeCommand, readIncomeState, readIncomeReceipts } =
    await import("./server");
describe("income repository boundary", () => {
    beforeEach(() => vi.resetAllMocks());
    it("passes the authenticated owner and original retry body to the transaction", async () => {
        const command = {
            requestId: "07589a4a-ec61-4667-9679-51c8ddfa84a1",
            action: "preference.weekStart",
            startOfWeek: 0,
        } as const;
        mocks.write.mockResolvedValue({ success: true, id: "owner" });
        await expect(executeIncomeCommand("owner", command)).resolves.toEqual({
            success: true,
        });
        expect(mocks.write).toHaveBeenCalledWith("owner", command);
    });
    it("decodes public receipt identities and encodes the affected transaction", async () => {
        const id = "01ARZ3NDEKTSV4RRFFQ69G5FAV";
        const command = {
            requestId: "07589a4a-ec61-4667-9679-51c8ddfa84a1",
            action: "receipt.assign",
            source: {
                provider: "bank",
                connectionId: `connection_${id}`,
                accountId: `account_${id}`,
                transactionId: `txn_${id}`,
            },
            target: { type: "employment", id: `employment_${id}` },
        } as const;
        mocks.write.mockResolvedValue({ success: true, id });
        await expect(executeIncomeCommand("owner", command)).resolves.toEqual({
            success: true,
            id: `txn_${id}`,
        });
        expect(mocks.write).toHaveBeenCalledWith("owner", {
            ...command,
            source: {
                provider: "bank",
                connectionId: id,
                accountId: id,
                transactionId: id,
            },
            target: { type: "employment", id },
        });
    });
    it.each([
        "01ARZ3NDEKTSV4RRFFQ69G5FAV",
        "account_01ARZ3NDEKTSV4RRFFQ69G5FAV",
    ])("rejects invalid employment IDs before writing: %s", async (id) => {
        await expect(
            executeIncomeCommand("owner", {
                requestId: "07589a4a-ec61-4667-9679-51c8ddfa84a1",
                action: "employment.archive",
                id,
            }),
        ).rejects.toMatchObject({ status: 400 });
        expect(mocks.write).not.toHaveBeenCalled();
    });
    it("exposes domain errors and sanitizes database diagnostics", async () => {
        mocks.state.mockRejectedValue(
            new DomainError("Too many income updates", 429),
        );
        await expect(readIncomeState("owner")).rejects.toMatchObject({
            status: 429,
        });
        expect(mocks.report).not.toHaveBeenCalled();
        mocks.state.mockRejectedValue({
            code: "XX000",
            message: "raw secret SQL",
        });
        await expect(readIncomeState("owner")).rejects.toMatchObject({
            status: 503,
        });
        expect(mocks.report).toHaveBeenCalledWith(
            "income_state",
            expect.objectContaining({ code: "XX000" }),
        );
    });
    it("rejects unverified response amounts", async () => {
        mocks.receipts.mockResolvedValue({
            receipts: [],
            totals: [{ net: "not money" }],
        });
        await expect(
            readIncomeReceipts("owner", {
                from: "2026-10-01",
                to: "2026-10-09",
                provider: "stripe",
                mode: "live",
                page: 1,
                limit: 100,
            }),
        ).rejects.toMatchObject({ status: 503 });
        expect(mocks.report).toHaveBeenCalledWith(
            "income_receipt_response",
            expect.anything(),
            expect.any(Object),
        );
    });
});
