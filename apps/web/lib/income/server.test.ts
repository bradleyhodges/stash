import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const mocks = vi.hoisted(() => ({
    client: vi.fn(),
    report: vi.fn(),
    rpc: vi.fn(),
    abort: vi.fn(),
}));
vi.mock("@repo/database", () => ({
    createSupabaseServiceClient: mocks.client,
}));
vi.mock("../wealth/server", () => ({ reportWealthFailure: mocks.report }));
const { executeIncomeCommand, readIncomeReceipts, readIncomeState } =
    await import("./server");
describe("income service repository", () => {
    beforeEach(() => {
        vi.resetAllMocks();
        mocks.client.mockResolvedValue({ rpc: mocks.rpc });
        mocks.rpc.mockReturnValue({ abortSignal: mocks.abort });
    });
    it("sends authenticated owner and exact retry body, bounds network time", async () => {
        const command = {
            requestId: "07589a4a-ec61-4667-9679-51c8ddfa84a1",
            action: "preference.weekStart",
            startOfWeek: 0,
        } as const;
        mocks.abort.mockResolvedValue({
            data: { success: true, id: "owner" },
            error: null,
        });
        await expect(executeIncomeCommand("owner", command)).resolves.toEqual({
            success: true,
            id: "owner",
        });
        expect(mocks.rpc).toHaveBeenCalledWith("income_command", {
            p_user: "owner",
            p_command: command,
        });
        expect(mocks.abort).toHaveBeenCalledWith(expect.any(AbortSignal));
    });
    it("exposes only approved errors and reports only safe codes", async () => {
        mocks.abort.mockResolvedValue({
            data: null,
            error: { code: "P0001", message: "Too many income updates" },
        });
        await expect(readIncomeState("owner")).rejects.toMatchObject({
            status: 429,
        });
        expect(mocks.report).not.toHaveBeenCalled();
        mocks.abort.mockResolvedValue({
            data: null,
            error: { code: "XX000", message: "raw secret SQL" },
        });
        await expect(readIncomeState("owner")).rejects.toMatchObject({
            status: 503,
        });
        expect(mocks.report).toHaveBeenCalledWith("income_state", "XX000");
    });
    it("rejects invalid outputs instead of returning unverified finance data", async () => {
        mocks.abort.mockResolvedValue({
            data: { receipts: [], totals: [{ net: "not money" }] },
            error: null,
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
        expect(mocks.report).toHaveBeenCalledWith("income_receipt_response");
    });
});
