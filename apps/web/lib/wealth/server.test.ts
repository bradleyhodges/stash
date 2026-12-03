import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const mocks = vi.hoisted(() => ({
    session: vi.fn(),
    client: vi.fn(),
    one: vi.fn(),
    report: vi.fn(),
    log: vi.fn(),
    write: vi.fn(),
}));
vi.mock("@repo/database/wealth/write", () => ({ writeWealth: mocks.write }));
vi.mock("@repo/database/wealth/read", () => ({ readWealth: vi.fn() }));
vi.mock("@repo/auth", () => ({ getSession: mocks.session }));
vi.mock("@repo/database/drizzle/client", () => ({ getDatabase: mocks.client }));
vi.mock("@repo/database/drizzle/query", async (original) => ({
    ...(await original<typeof import("@repo/database/drizzle/query")>()),
    queryOne: mocks.one,
}));
vi.mock("@repo/observability/error", () => ({
    captureSentryException: mocks.report,
}));
vi.mock("@repo/observability/server", () => ({
    applicationLogger: () => ({ error: mocks.log }),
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
        mocks.session.mockResolvedValue({ user: { id: "owner" } });
        mocks.one.mockResolvedValue(null);
        await expect(requireWealthUser()).rejects.toMatchObject({
            status: 401,
        });
        mocks.one.mockResolvedValue({ id: "owner" });
        await expect(requireWealthUser()).resolves.toBe("owner");
        mocks.one.mockRejectedValue(new Error("private SQL details"));
        await expect(requireWealthUser()).rejects.toMatchObject({
            status: 503,
            message: "Financial data is temporarily unavailable",
        });
    });
    it("shapes known errors and records database diagnostics for administrators", async () => {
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
        expect(mocks.log).not.toHaveBeenCalled();
        const failure = Object.assign(new Error("relation does not exist"), {
            code: "42P01",
        });
        Object.defineProperties(failure, {
            query: { value: "select * from missing where id = $1" },
            parameters: { value: ["owner"] },
        });
        mocks.write.mockRejectedValue(failure);
        const rejection = await executeWealthCommand("owner", command).catch(
            (error: unknown) => error,
        );
        expect(rejection).toMatchObject({ status: 503 });
        // The browser receives a generic message; the administrator log keeps the cause.
        expect(JSON.stringify(rejection)).not.toContain("relation");
        expect(mocks.log).toHaveBeenCalledWith(
            "wealth.failed",
            expect.objectContaining({
                operation: "command",
                code: "42P01",
                error: expect.objectContaining({
                    message: "Database operation failed",
                    stack: expect.stringContaining("server.test.ts"),
                }),
                context: { action: command.action },
            }),
        );
        expect(JSON.stringify(mocks.log.mock.calls)).not.toMatch(
            /select|owner/,
        );
        const [reported] = mocks.report.mock.calls[0];
        expect(reported).not.toBe(failure);
        expect(reported.stack).not.toContain("relation does not exist");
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
