import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const mocks = vi.hoisted(() => ({
    session: vi.fn(),
    client: vi.fn(),
    report: vi.fn(),
    write: vi.fn(),
}));
vi.mock("@repo/database/wealth/write", () => ({ writeWealth: mocks.write }));
vi.mock("@repo/database/wealth/read", () => ({ readWealth: vi.fn() }));
vi.mock("@repo/auth", () => ({ getSession: mocks.session }));
vi.mock("@repo/database", () => ({
    createSupabaseServiceClient: mocks.client,
}));
vi.mock("@repo/observability/error", () => ({
    captureSentryException: mocks.report,
}));
const { executeWealthCommand, requireWealthUser } = await import("./server");
const { DomainError } = await import("@repo/database/query");

describe("wealth authenticated owner", () => {
    beforeEach(() => {
        vi.resetAllMocks();
    });
    it("denies sessions without a signed ID, with no email lookup", async () => {
        mocks.session.mockResolvedValue({
            user: { email: "someone@example.test" },
        });
        await expect(requireWealthUser()).rejects.toMatchObject({
            status: 401,
        });
        expect(mocks.client).not.toHaveBeenCalled();
    });
    it("verifies that the current user still exists", async () => {
        const query = {
            select: vi.fn(),
            eq: vi.fn(),
            abortSignal: vi.fn(),
            maybeSingle: vi.fn(),
        };
        query.select.mockReturnValue(query);
        query.eq.mockReturnValue(query);
        query.abortSignal.mockReturnValue(query);
        mocks.session.mockResolvedValue({ user: { id: "owner" } });
        mocks.client.mockResolvedValue({ from: vi.fn(() => query) });
        query.maybeSingle.mockResolvedValue({ data: null, error: null });
        await expect(requireWealthUser()).rejects.toMatchObject({
            status: 401,
        });
        query.maybeSingle.mockResolvedValue({
            data: { id: "owner" },
            error: null,
        });
        await expect(requireWealthUser()).resolves.toBe("owner");
        expect(query.eq).toHaveBeenCalledWith("id", "owner");
    });
    it("shapes known errors and excludes raw SQL details from diagnostics", async () => {
        const command = {
            action: "snapshot.create",
            requestId: "66b60f01-2c29-481b-826f-92b91f701b30",
            date: "2026-10-09",
        } as const;
        mocks.write.mockRejectedValue(
            new DomainError("Principal exceeds the remaining balance"),
        );
        await expect(
            executeWealthCommand("owner", command),
        ).rejects.toMatchObject({
            status: 409,
            message: "Principal exceeds the remaining balance",
        });
        expect(mocks.report).not.toHaveBeenCalled();
        mocks.write.mockRejectedValue({
            code: "XX000",
            message: "secret SQL data",
        });
        await expect(
            executeWealthCommand("owner", command),
        ).rejects.toMatchObject({ status: 503 });
        expect(mocks.report.mock.calls[0]?.[0]?.message).toBe(
            "Wealth command failed",
        );
        expect(JSON.stringify(mocks.report.mock.calls)).not.toContain(
            "secret SQL data",
        );
    });
    it("decodes the account ID for owned writes and encodes the resulting ID", async () => {
        const id = "01M4QMYT73B7FANB0FQAXJ26CM";
        const command = {
            action: "account.nickname",
            requestId: "66b60f01-2c29-481b-826f-92b91f701b30",
            id: `account_${id}`,
            nickname: "Credit Card",
        } as const;
        mocks.write.mockResolvedValue({ success: true, id });
        await expect(executeWealthCommand("owner", command)).resolves.toEqual({
            success: true,
            id: command.id,
        });
        expect(mocks.write).toHaveBeenCalledWith("owner", { ...command, id });
        mocks.write.mockClear();
        await expect(
            executeWealthCommand("owner", { ...command, id }),
        ).rejects.toMatchObject({ status: 400 });
        expect(mocks.write).not.toHaveBeenCalled();
    });
});
