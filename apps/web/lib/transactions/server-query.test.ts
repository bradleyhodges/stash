import { beforeEach, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const mocks = vi.hoisted(() => ({
    unsafe: vi.fn(),
    catalogue: vi.fn(),
    feed: vi.fn(),
    report: vi.fn(),
}));
vi.mock("@repo/database/drizzle/client", () => ({
    getDatabase: () => ({ $client: { unsafe: mocks.unsafe } }),
}));
vi.mock("@repo/database/transactions/categories", () => ({
    readTransactionCategoryCatalogue: mocks.catalogue,
}));
vi.mock("@repo/database/transactions/feed", () => ({
    readTransactionFeed: mocks.feed,
}));
vi.mock("@repo/database/transactions/write", () => ({
    writeTransaction: vi.fn(),
}));
vi.mock("./presentation-server", () => ({ presentTransactions: vi.fn() }));
vi.mock("../wealth/server", async () => ({
    ...(await vi.importActual<typeof import("../wealth/security")>(
        "../wealth/security",
    )),
    reportWealthFailure: mocks.report,
}));

import { exportTransactions } from "./server";

beforeEach(() => {
    vi.resetAllMocks();
    mocks.catalogue.mockResolvedValue({ categories: [], rows: [] });
    mocks.unsafe.mockResolvedValue([]);
});
function context() {
    mocks.unsafe
        .mockResolvedValueOnce([{ id: "connection" }])
        .mockResolvedValueOnce([
            {
                id: "01ARZ3NDEKTSV4RRFFQ69G5FA0",
                name: "Everyday",
                user_redbark_id: "connection",
                account_number: null,
                institution_logo: null,
            },
        ])
        .mockResolvedValueOnce([]);
}
it("binds owner and full account identities while escaping literal search text", async () => {
    context();
    const search = "O'Reilly_%";
    expect(
        await exportTransactions("owner", { search, direction: "expense" }),
    ).toEqual([]);
    expect(mocks.unsafe.mock.calls[0][1]).toContain("owner");
    expect(mocks.unsafe.mock.calls[1][0]).toContain("deleted_at is null");
    const [statement, parameters] = mocks.unsafe.mock.calls[3];
    expect(statement).toContain("t.user_redbark_id =");
    expect(statement).toContain("and t.account_id =");
    expect(statement).toContain("t.amount < 0");
    expect(statement).toContain("t.amount::double precision as amount");
    expect(statement).toContain("t.deleted_at is null");
    expect(statement).not.toContain(search);
    expect(parameters).toContain("connection");
    expect(parameters).toContain("01ARZ3NDEKTSV4RRFFQ69G5FA0");
    expect(parameters).toContain("%O'Reilly\\_\\%%");
});
it("does not scan when no owned connections exist", async () => {
    expect(await exportTransactions("owner", {})).toEqual([]);
    expect(mocks.unsafe).toHaveBeenCalledTimes(3);
});
it("does not issue a scan for an already aborted request", async () => {
    context();
    await expect(
        exportTransactions("owner", {}, AbortSignal.abort()),
    ).rejects.toThrow();
    expect(mocks.unsafe).toHaveBeenCalledTimes(3);
});
it("does not expose database details when resolving transaction context fails", async () => {
    mocks.unsafe.mockRejectedValueOnce(
        new Error("private SQL and financial values"),
    );
    await expect(exportTransactions("owner", {})).rejects.toMatchObject({
        status: 503,
        message:
            "Your transaction information could not be updated or loaded. Please try again",
    });
    expect(JSON.stringify(mocks.report.mock.calls)).not.toContain(
        "private SQL",
    );
});
