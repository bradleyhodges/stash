import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { closeDatabase, transactionClient } from "@repo/database/transaction";
import { selectedAccounts } from "@repo/database/transactions/filters";
import {
    afterAll,
    beforeAll,
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from "vitest";

// These scenarios execute native read SQL only against session-local temporary tables.
const integration = process.env.STASH_DATABASE_TESTS === "1";
let connection: Awaited<
    ReturnType<ReturnType<typeof transactionClient>["reserve"]>
>;
beforeAll(async () => {
    if (!integration) return;
    if (!process.env.DATABASE_URL)
        process.loadEnvFile("../../packages/database/.env");
    if (
        !process.env.DATABASE_URL ||
        !["localhost", "127.0.0.1", "::1"].includes(
            new URL(process.env.DATABASE_URL).hostname,
        )
    )
        throw new Error(
            "Transaction integration tests require a local PostgreSQL database",
        );
    connection = await transactionClient().reserve();
    await connection`begin`;
});
afterAll(async () => {
    if (!integration) return;
    if (connection) {
        await connection`rollback`;
        connection.release();
    }
    await closeDatabase();
});

vi.mock("server-only", () => ({}));
vi.mock("@repo/database/budget-matching/read", () => ({
    readBillMatchingProjection: vi.fn(async () => ({
        links: new Map(),
        statuses: new Map(),
        sources: [],
    })),
}));
const mocks = vi.hoisted(() => ({
    client: vi.fn(),
    report: vi.fn(),
    write: vi.fn(),
    feed: vi.fn(),
}));
vi.mock("@repo/database/transactions/write", () => ({
    writeTransaction: mocks.write,
}));
vi.mock("@repo/database/drizzle/client", () => ({ getDatabase: mocks.client }));
vi.mock("@repo/database/transactions/feed", () => ({
    readTransactionFeed: mocks.feed,
}));
vi.mock("../wealth/server", async () => ({
    ...(await vi.importActual<typeof import("../wealth/security")>(
        "../wealth/security",
    )),
    reportWealthFailure: mocks.report,
}));
const {
    exportTransactions,
    readSuggestions,
    readTransactions,
    readTransaction,
    updateTransactions,
} = await import("./server");

type Row = Record<string, unknown>;
interface Call {
    table: string;
    sql: string;
    params: unknown[];
    parameterBytes: number;
}

describe.skipIf(!integration)("native transaction read integration", () => {
    async function cacheFixture(
        feed: Row[],
        annotations: Row[] = [],
        merchantRows?: Row[],
        categories: Row[] = [],
        rules: Row[] = [],
        catalogueCategories: Row[] = [],
        accounts: Row[] = [],
    ) {
        await connection`rollback`;
        await connection`begin`;
        const calls: Call[] = [];
        let activeLookups = 0;
        let maxActiveLookups = 0;
        const tables: Record<string, Row[]> = {
            user_redbark: [{ id: "01ARZ3NDEKTSV4RRFFQ69G5FA1", user: "owner" }],
            redbark_account: [
                ...accounts,
                {
                    id: "01ARZ3NDEKTSV4RRFFQ69G5FA0",
                    name: "Everyday",
                    user_redbark_id: "01ARZ3NDEKTSV4RRFFQ69G5FA1",
                    user: "owner",
                    deleted_at: null,
                },
            ],
            transaction_rule: rules,
            redbark_transaction: feed,
            transaction_annotation: annotations,
            category: [
                {
                    id: "fixture-group",
                    name: "Other",
                    user: "owner",
                    position: 1,
                },
                ...[...categories, ...catalogueCategories]
                    .filter((row) => !row.archived && !row.deleted_at)
                    .map((row) => ({
                        ...row,
                        user:
                            row.user_redbark_id === "01ARZ3NDEKTSV4RRFFQ69G5FA1"
                                ? "owner"
                                : "other",
                        parent_id:
                            row.parent_id ??
                            (catalogueCategories.includes(row)
                                ? null
                                : "fixture-group"),
                        colour: row.color,
                        position: 0,
                    })),
            ],
            redbark_category: [...categories, ...catalogueCategories].map(
                (row) => ({
                    archived: false,
                    stash_category_id: row.id,
                    parent_id: null,
                    source_parent_id: null,
                    position: 0,
                    color: null,
                    icon: null,
                    tabler_icon: null,
                    changed_at: "2026-10-12",
                    deleted_at: null,
                    "user_redbark.user":
                        row.user_redbark_id === "01ARZ3NDEKTSV4RRFFQ69G5FA1"
                            ? "owner"
                            : "other",
                    ...row,
                }),
            ),
            merchant:
                merchantRows ??
                [
                    ...new Set(
                        feed.map((row) => row.merchant_id).filter(Boolean),
                    ),
                ].map((id) => ({ id, merchant_name: `Merchant ${id}` })),
            recurring_decision: [],
        };
        for (const [table, rows] of Object.entries(tables)) {
            await connection.unsafe(
                `create temp table if not exists "${table}" as select * from stash."${table}" with no data`,
            );
            await connection.unsafe(`truncate pg_temp."${table}"`);
            if (rows.length)
                await connection.unsafe(
                    `insert into pg_temp."${table}" select * from jsonb_populate_recordset(null::pg_temp."${table}", $1::text::jsonb)`,
                    [JSON.stringify(rows)],
                );
        }

        // Exercise the shipped identity resolver against the same temporary tables as the feed
        const migration = await readFile(
            new URL(
                "../../../../packages/database/drizzle/bootstrap/0030-redbark-transaction-aliases.sql",
                import.meta.url,
            ),
            "utf8",
        );
        const resolver = migration.match(
            /^CREATE FUNCTION stash\.resolve_bank_transaction[\s\S]*?^\$\$;/m,
        )?.[0];
        if (!resolver)
            throw new Error(
                "The Redbark identity migration is missing its resolver",
            );
        await connection.unsafe(resolver.replace(/stash\./g, "pg_temp."));

        const unsafe = (statement: string, params: unknown[] = []) => {
            const table =
                /from (?:"stash"|stash)\."([^"]+)"/.exec(statement)?.[1] ??
                "unknown";
            calls.push({
                table,
                sql: statement,
                params,
                parameterBytes: JSON.stringify(params).length,
            });
            const lookup = [
                "transaction_annotation",
                "merchant",
                "redbark_category",
            ].includes(table);
            if (lookup) {
                activeLookups++;
                maxActiveLookups = Math.max(maxActiveLookups, activeLookups);
            }
            const pending = connection.unsafe(
                statement.replace(/(?:"stash"|stash)\./g, "pg_temp."),
                params as never[],
            );
            const result = pending.finally(() => {
                if (lookup) activeLookups--;
            });

            return Object.assign(result, { cancel: () => pending.cancel() });
        };
        const rpc = vi.fn(
            (
                name: string,
                args: {
                    p_user: string;
                    p_accounts: string[];
                    p_direction: string;
                    p_search: string;
                    p_selection?: {
                        id: string;
                        user_redbark_id: string;
                        account_id: string;
                    }[];
                    p_page: number;
                    p_limit: number;
                },
            ) => ({
                abortSignal: vi.fn(async () => {
                    expect(name).toBe("stash_transaction_feed");
                    const rows = feed
                        .filter(
                            (row) =>
                                row.deleted_at === null &&
                                tables.user_redbark.some(
                                    (connection) =>
                                        connection.id === row.user_redbark_id &&
                                        connection.user === args.p_user,
                                ) &&
                                tables.redbark_account.some(
                                    (account) =>
                                        account.id === row.account_id &&
                                        account.user_redbark_id ===
                                            row.user_redbark_id &&
                                        account.user === args.p_user &&
                                        account.deleted_at === null,
                                ) &&
                                (!args.p_accounts.length ||
                                    args.p_accounts.includes(
                                        String(row.account_id),
                                    )) &&
                                (args.p_direction === "any" ||
                                    (args.p_direction === "income"
                                        ? Number(row.amount) > 0
                                        : Number(row.amount) < 0)) &&
                                (!args.p_selection ||
                                    args.p_selection.some(
                                        (selected) =>
                                            selected.id === row.id &&
                                            selected.account_id ===
                                                row.account_id &&
                                            selected.user_redbark_id ===
                                                row.user_redbark_id,
                                    )) &&
                                (!args.p_search ||
                                    [
                                        row.description,
                                        row.reference,
                                        row.merchant_name,
                                    ].some((value) =>
                                        String(value ?? "")
                                            .toLowerCase()
                                            .includes(
                                                args.p_search.toLowerCase(),
                                            ),
                                    )),
                        )
                        .sort(
                            (a, b) =>
                                Number(b.status === "pending") -
                                    Number(a.status === "pending") ||
                                String(b.date ?? "").localeCompare(
                                    String(a.date ?? ""),
                                ) ||
                                String(a.id).localeCompare(String(b.id)),
                        );
                    const page = Math.min(
                        args.p_page,
                        Math.max(1, Math.ceil(rows.length / args.p_limit)),
                    );

                    return {
                        error: null,
                        data: {
                            page,
                            total: rows.length,
                            totalEntries: rows.length,
                            rows: rows
                                .slice(
                                    (page - 1) * args.p_limit,
                                    page * args.p_limit,
                                )
                                .map((row) => ({
                                    transfer_counterpart_id: null,
                                    transfer_counterpart_connection_id: null,
                                    transfer_counterpart_account_id: null,
                                    presentation_transfer_account_id: null,
                                    presentation_transfer_connection_id: null,
                                    ...row,
                                })),
                        },
                    };
                }),
            }),
        );
        mocks.client.mockReturnValue({
            $client: { unsafe },
        });
        mocks.feed.mockImplementation(
            async (_db, user, filters, selection, signal) => {
                signal?.throwIfAborted();
                const result = await rpc("stash_transaction_feed", {
                    p_user: user,
                    p_accounts: selectedAccounts(filters),
                    p_direction: filters.direction ?? "any",
                    p_search: filters.search ?? "",
                    p_page: filters.page,
                    p_limit: filters.limit,
                    ...(selection && {
                        p_selection: selection.map(
                            (row: {
                                id: string;
                                accountId: string;
                                connectionId: string;
                            }) => ({
                                id: row.id,
                                account_id: row.accountId,
                                user_redbark_id: row.connectionId,
                            }),
                        ),
                    }),
                }).abortSignal();

                return result.data;
            },
        );

        return {
            calls,
            rpc,
            get maxActiveLookups() {
                return maxActiveLookups;
            },
        };
    }

    function transaction(
        index: number,
        id = `01ARZ3NDEKTSV4RRFFQ69${String(index).padStart(5, "0")}`,
    ): Row {
        return {
            id,
            user_redbark_id: "01ARZ3NDEKTSV4RRFFQ69G5FA1",
            account_id: "01ARZ3NDEKTSV4RRFFQ69G5FA0",
            date: "2026-10-01",
            description: "Cached payment",
            merchant_name: null,
            merchant_id: "merchant",
            amount: -10000,
            currency: "AUD",
            status: "posted",
            category_id: null,
            deleted_at: null,
        };
    }

    it("paginates pending entries ahead of newer posted transactions", async () => {
        const posted: Row = { ...transaction(0), date: "2026-10-12" };
        const pending: Row = {
            ...transaction(1),
            date: "2026-09-01",
            status: "pending",
        };
        await cacheFixture([posted, pending]);
        const first = await readTransactions("owner", { page: 1, limit: 1 });
        expect(first.transactions.map((row) => row.id)).toEqual([pending.id]);
        expect(first.totalEntries).toBe(2);
        const second = await readTransactions("owner", { page: 2, limit: 1 });
        expect(second.transactions.map((row) => row.id)).toEqual([posted.id]);
    });

    it("keeps pending first after effective category and date selection", async () => {
        await cacheFixture([
            { ...transaction(0), date: "2026-10-12" },
            { ...transaction(1), date: "2026-09-01", status: "pending" },
        ]);
        const result = await readTransactions("owner", {
            page: 1,
            limit: 1,
            from: "2026-09-01",
            categories: ["Uncategorised"],
        });
        expect(result.transactions[0].id).toBe(transaction(1).id);
        expect(result.total).toBe(2);
    });

    it("preserves both confirmed feed legs and original categorisation while showing each account logo", async () => {
        const connection = "01ARZ3NDEKTSV4RRFFQ69G5FA1";
        const destination = "01ARZ3NDEKTSV4RRFFQ69G5FA2";
        const debit = transaction(0);
        const credit = {
            ...transaction(1),
            account_id: destination,
            amount: 10000,
        };
        const fixture = await cacheFixture(
            [],
            [],
            [],
            [],
            [],
            [],
            [
                {
                    id: destination,
                    user_redbark_id: connection,
                    name: "Savings",
                    user: "owner",
                    institution_logo: "https://savings.example/logo.png",
                    deleted_at: null,
                },
            ],
        );
        mocks.feed.mockResolvedValueOnce({
            page: 1,
            total: 2,
            totalEntries: 1,
            rows: [debit, credit].map((row, index) => ({
                ...row,
                transfer_counterpart_id:
                    index === 0 ? transaction(1).id : debit.id,
                transfer_counterpart_connection_id: connection,
                transfer_counterpart_account_id:
                    index === 0 ? destination : debit.account_id,
                presentation_transfer_connection_id: connection,
                presentation_transfer_account_id:
                    index === 0 ? destination : debit.account_id,
            })),
        });
        const result = await readTransactions("owner", { page: 1, limit: 1 });
        expect(result.total).toBe(2);
        expect(result.totalEntries).toBe(1);
        expect(result.transactions).toHaveLength(2);
        const anchors = result.transactions.map((row) => row.anchorId);
        expect(anchors).toEqual(
            result.transactions.map((row) => {
                const digest = createHash("sha512")
                    .update(
                        `stash:transaction-row:v2\0${JSON.stringify([row.connectionId, row.accountId, row.id])}`,
                    )
                    .digest()
                    .subarray(0, 32)
                    .toString("base64url");

                return `transaction-${digest}`;
            }),
        );
        expect(new Set(anchors).size).toBe(2);
        expect(
            result.transactions.map((row) => row.transfer?.direction),
        ).toEqual(["outgoing", "incoming"]);
        expect(
            result.transactions.map((row) => row.presentation?.label),
        ).toEqual(["Transfer to Savings", "Transfer from Everyday"]);
        expect(result.transactions[1].accountLogo).toBe(
            "https://savings.example/logo.png",
        );
        expect(
            result.transactions.every(
                (row) => row.category === "Uncategorised" && !row.isTransfer,
            ),
        ).toBe(true);
        expect(
            fixture.calls.some((call) => call.table === "redbark_transaction"),
        ).toBe(false);
    });

    it("uses account nicknames in transaction rows, filters and exports", async () => {
        await cacheFixture(
            [{ ...transaction(0), account_id: "01ARZ3NDEKTSV4RRFFQ69G5FA2" }],
            [],
            undefined,
            [],
            [],
            [],
            [
                {
                    id: "01ARZ3NDEKTSV4RRFFQ69G5FA2",
                    name: "Bank credit product",
                    nickname: "Credit Card",
                    institution_logo: "https://bank.example/logo.png",
                    user_redbark_id: "01ARZ3NDEKTSV4RRFFQ69G5FA1",
                    user: "owner",
                    deleted_at: null,
                },
            ],
        );
        const result = await readTransactions("owner", { page: 1, limit: 25 });
        expect(
            result.accounts.find((a) => a.id === "01ARZ3NDEKTSV4RRFFQ69G5FA2")
                ?.name,
        ).toBe("Credit Card");
        expect(result.transactions[0].accountName).toBe("Credit Card");
        expect(
            result.accounts.find((account) => account.name === "Credit Card")
                ?.institutionLogo,
        ).toBe("https://bank.example/logo.png");
        expect((await exportTransactions("owner", {}))[0].accountName).toBe(
            "Credit Card",
        );
    });

    it("resolves transaction links by all three identity fields outside the current page", async () => {
        const fixture = await cacheFixture([
            ...Array.from({ length: 120 }, (_, i) => transaction(i)),
            transaction(200, "01ARZ3NDEKTSV4RRFFQ69G5FA6"),
            {
                ...transaction(201, "01ARZ3NDEKTSV4RRFFQ69G5FA6"),
                account_id: "01ARZ3NDEKTSV4RRFFQ69G5FA4",
                description: "Wrong record",
            },
        ]);
        const result = await readTransaction("owner", {
            id: "01ARZ3NDEKTSV4RRFFQ69G5FA6",
            connectionId: "01ARZ3NDEKTSV4RRFFQ69G5FA1",
            accountId: "01ARZ3NDEKTSV4RRFFQ69G5FA0",
        });
        expect(result.transaction).toMatchObject({
            id: "01ARZ3NDEKTSV4RRFFQ69G5FA6",
            description: "Cached payment",
            accountId: "01ARZ3NDEKTSV4RRFFQ69G5FA0",
        });
        expect(fixture.rpc).toHaveBeenCalledWith(
            "stash_transaction_feed",
            expect.objectContaining({
                p_selection: [
                    {
                        user_redbark_id: "01ARZ3NDEKTSV4RRFFQ69G5FA1",
                        account_id: "01ARZ3NDEKTSV4RRFFQ69G5FA0",
                        id: "01ARZ3NDEKTSV4RRFFQ69G5FA6",
                    },
                ],
            }),
        );
    });

    it("rejects missing, deleted, foreign and mismatched transaction identities", async () => {
        await cacheFixture([
            {
                ...transaction(0, "01ARZ3NDEKTSV4RRFFQ69G5FA8"),
                deleted_at: "2026-10-01",
            },
            transaction(1, "01ARZ3NDEKTSV4RRFFQ69G5FA7"),
        ]);
        for (const [user, id, connectionId, accountId] of [
            [
                "owner",
                "01ARZ3NDEKTSV4RRFFQ69G5FA9",
                "01ARZ3NDEKTSV4RRFFQ69G5FA1",
                "01ARZ3NDEKTSV4RRFFQ69G5FA0",
            ],
            [
                "owner",
                "01ARZ3NDEKTSV4RRFFQ69G5FA8",
                "01ARZ3NDEKTSV4RRFFQ69G5FA1",
                "01ARZ3NDEKTSV4RRFFQ69G5FA0",
            ],
            [
                "foreign",
                "01ARZ3NDEKTSV4RRFFQ69G5FA7",
                "01ARZ3NDEKTSV4RRFFQ69G5FA1",
                "01ARZ3NDEKTSV4RRFFQ69G5FA0",
            ],
            [
                "owner",
                "01ARZ3NDEKTSV4RRFFQ69G5FA7",
                "01ARZ3NDEKTSV4RRFFQ69G5FA5",
                "01ARZ3NDEKTSV4RRFFQ69G5FA0",
            ],
            [
                "owner",
                "01ARZ3NDEKTSV4RRFFQ69G5FA7",
                "01ARZ3NDEKTSV4RRFFQ69G5FA1",
                "01ARZ3NDEKTSV4RRFFQ69G5FA4",
            ],
        ])
            await expect(
                readTransaction(user, { id, connectionId, accountId }),
            ).rejects.toMatchObject({ status: 404 });
    });

    it("opens the surviving transaction from a link to a retired duplicate account", async () => {
        const canonical = transaction(0, "01ARZ3NDEKTSV4RRFFQ69G5FA7");
        const aliasAccount = "01ARZ3NDEKTSV4RRFFQ69G5FA4";
        const aliasId = "01ARZ3NDEKTSV4RRFFQ69G5FA8";
        await cacheFixture(
            [
                canonical,
                {
                    ...transaction(1, aliasId),
                    account_id: aliasAccount,
                    deleted_at: "2026-12-12",
                    duplicate_of_id: canonical.id,
                },
            ],
            [],
            [],
            [],
            [],
            [],
            [
                {
                    id: aliasAccount,
                    user_redbark_id: canonical.user_redbark_id,
                    user: "owner",
                    name: "Old account",
                    deleted_at: "2026-12-12",
                },
            ],
        );

        const result = await readTransaction("owner", {
            id: aliasId,
            connectionId: String(canonical.user_redbark_id),
            accountId: aliasAccount,
        });
        expect(result.transaction.id).toBe(canonical.id);
        expect(result.transaction.accountId).toBe(canonical.account_id);
    });

    it("keeps a confirmed transfer title on a single transaction review without inventing a grouped row", async () => {
        const destination = "01ARZ3NDEKTSV4RRFFQ69G5FA2";
        await cacheFixture(
            [
                {
                    ...transaction(0),
                    presentation_transfer_account_id: destination,
                    presentation_transfer_connection_id:
                        "01ARZ3NDEKTSV4RRFFQ69G5FA1",
                },
            ],
            [],
            [],
            [],
            [],
            [],
            [
                {
                    id: destination,
                    user_redbark_id: "01ARZ3NDEKTSV4RRFFQ69G5FA1",
                    user: "owner",
                    name: "Savings",
                    deleted_at: null,
                },
            ],
        );
        const result = await readTransaction("owner", {
            id: String(transaction(0).id),
            connectionId: "01ARZ3NDEKTSV4RRFFQ69G5FA1",
            accountId: "01ARZ3NDEKTSV4RRFFQ69G5FA0",
        });
        expect(result.transaction.presentation?.label).toBe(
            "Transfer to Savings",
        );
        expect(result.transaction.transfer).toBeUndefined();
        expect(result.transaction.isTransfer).toBe(false);
    });

    it("filters expense picker pages and exports by debit direction", async () => {
        await cacheFixture([
            transaction(0, "01ARZ3NDEKTSV4RRFFQ69G5FAA"),
            { ...transaction(1, "01ARZ3NDEKTSV4RRFFQ69G5FAB"), amount: 10000 },
        ]);
        const result = await readTransactions("owner", {
            page: 1,
            limit: 25,
            direction: "expense",
        });
        expect(result.transactions.map((t) => t.id)).toEqual([
            "01ARZ3NDEKTSV4RRFFQ69G5FAA",
        ]);
        expect(result.total).toBe(1);
        expect(
            (await exportTransactions("owner", { direction: "expense" })).map(
                (t) => t.id,
            ),
        ).toEqual(["01ARZ3NDEKTSV4RRFFQ69G5FAA"]);
    });

    describe("bounded transaction cache lookups", () => {
        beforeEach(() => {
            vi.resetAllMocks();
        });

        it("round-trips condition groups and applies complete matches to transactions and exports", async () => {
            await cacheFixture(
                [
                    { ...transaction(0), description: "Telco mobile" },
                    { ...transaction(1), description: "Telco broadband" },
                    { ...transaction(2), description: "Fibre bill" },
                ],
                [],
                undefined,
                [],
                [
                    {
                        id: "rule",
                        user: "owner",
                        name: "Internet",
                        pattern: "Telco",
                        conditions: [["Telco", "broadband"], ["Fibre"]],
                        category: "Utilities",
                        direction: "expense",
                        is_transfer: false,
                        enabled: true,
                    },
                ],
            );
            const selection = {
                page: 1,
                search: "",
                account: "",
                from: "",
                to: "",
            };
            const result = await readTransactions("owner", selection);
            expect(result.rules[0].conditions).toEqual([
                ["Telco", "broadband"],
                ["Fibre"],
            ]);
            expect(result.transactions.map((row) => row.categorisedBy)).toEqual(
                ["bank", "rule", "rule"],
            );
            const exported = await exportTransactions("owner", selection);
            expect(exported.map((row) => row.categorisedBy)).toEqual([
                "bank",
                "rule",
                "rule",
            ]);
        });

        it("filters by effective categories before counting and pagination, then exports every matching row", async () => {
            const rows: Row[] = Array.from({ length: 610 }, (_, i) => ({
                ...transaction(i),
                category_id: "food",
                description: i >= 500 ? "Electricity" : "Grocer",
            }));
            await cacheFixture(
                rows,
                [
                    {
                        user: "owner",
                        user_redbark_id: "01ARZ3NDEKTSV4RRFFQ69G5FA1",
                        account_id: "01ARZ3NDEKTSV4RRFFQ69G5FA0",
                        transaction_id: rows[505].id,
                        category: "Medical",
                        note: "Reviewed",
                        is_transfer: false,
                    },
                ],
                [],
                [
                    {
                        id: "food",
                        user_redbark_id: "01ARZ3NDEKTSV4RRFFQ69G5FA1",
                        name: "Groceries",
                        deleted_at: null,
                    },
                ],
                [
                    {
                        id: "rule",
                        user: "owner",
                        name: "Bills",
                        pattern: "Electricity",
                        category: "Utilities",
                        direction: "expense",
                        is_transfer: false,
                        enabled: true,
                    },
                ],
            );
            const filters = {
                page: 2,
                limit: 50,
                categories: ["Utilities", "Medical"],
            };
            const page = await readTransactions("owner", filters);
            expect(page.total).toBe(110);
            expect(page.transactions).toHaveLength(50);
            expect(page.transactions[0].id).toBe(rows[550].id);
            const exported = await exportTransactions("owner", filters);
            expect(exported).toHaveLength(110);
            expect(
                exported.find((row) => row.id === rows[505].id),
            ).toMatchObject({
                category: "Medical",
                categorisedBy: "you",
                note: "Reviewed",
            });
            expect(
                (await readTransactions("owner", { ...filters, page: 999 }))
                    .page,
            ).toBe(3);
            expect(
                (
                    await readTransactions("owner", {
                        page: 1,
                        categories: ["Not present"],
                    })
                ).total,
            ).toBe(0);
        });

        it("combines selected accounts while excluding unowned accounts and connections", async () => {
            await cacheFixture(
                [
                    transaction(0),
                    {
                        ...transaction(1),
                        account_id: "01ARZ3NDEKTSV4RRFFQ69G5FA3",
                    },
                    { ...transaction(2), account_id: "foreign" },
                    {
                        ...transaction(3),
                        account_id: "01ARZ3NDEKTSV4RRFFQ69G5FA3",
                        user_redbark_id: "foreign",
                    },
                ],
                [],
                [],
                [],
                [],
                [],
                [
                    {
                        id: "01ARZ3NDEKTSV4RRFFQ69G5FA3",
                        name: "Savings",
                        user_redbark_id: "01ARZ3NDEKTSV4RRFFQ69G5FA1",
                        user: "owner",
                        deleted_at: null,
                    },
                ],
            );
            expect(
                (
                    await readTransactions("owner", {
                        page: 1,
                        accounts: [
                            "01ARZ3NDEKTSV4RRFFQ69G5FA0",
                            "01ARZ3NDEKTSV4RRFFQ69G5FA3",
                            "foreign",
                        ],
                    })
                ).total,
            ).toBe(2);
            expect(
                await exportTransactions("owner", { accounts: ["foreign"] }),
            ).toEqual([]);
        });

        it("shares precise time filtering between paginated reads and exports", async () => {
            const dates = [
                "2026-10-09T06:29:59Z",
                "2026-10-09T14:30:00+08:00",
                "2026-10-10T06:30:01Z",
                "2026-10-10",
                null,
            ];
            await cacheFixture(
                dates.map((date, i) => ({ ...transaction(i), date })),
                [],
                [],
            );
            const range = {
                from: "2026-10-09T06:30:00Z",
                to: "2026-10-10T06:30:00Z",
            };
            const list = await readTransactions("owner", { ...range, page: 1 });
            expect(list.total).toBe(2);
            expect(
                (await exportTransactions("owner", range))
                    .map((row) => row.id)
                    .sort(),
            ).toEqual(list.transactions.map((row) => row.id).sort());
        });

        it("never silently truncates exports and honours cancellation", async () => {
            await cacheFixture(
                Array.from({ length: 10001 }, (_, i) => transaction(i)),
                [],
                [],
            );
            await expect(exportTransactions("owner", {})).rejects.toThrow(
                "Too many records",
            );
            await cacheFixture([transaction(0)], [], []);
            await expect(
                exportTransactions("owner", {}, AbortSignal.abort()),
            ).rejects.toThrow();
        });

        it("paginates date identities without counting or enriching the complete selection", async () => {
            const fixture = await cacheFixture(
                Array.from({ length: 1000 }, (_, i) => transaction(i)),
            );
            const state = await readTransactions("owner", {
                page: 2,
                limit: 25,
                from: "2026-10-01",
                to: "2026-10-01",
            });
            expect(state.total).toBe(1000);
            expect(state.transactions).toHaveLength(25);
            expect(
                fixture.calls.filter(
                    (call) => call.table === "redbark_transaction",
                ),
            ).toHaveLength(3);
            expect(
                fixture.calls
                    .filter((call) => call.table === "redbark_transaction")
                    .every((call) => !call.sql.includes("count(")),
            ).toBe(true);
            const annotations = fixture.calls.filter(
                (call) => call.table === "transaction_annotation",
            );
            expect(annotations).toHaveLength(1);
            expect(annotations[0].params.slice(3, -1)).toEqual(
                state.transactions.map((row) => row.id),
            );
            expect(
                fixture.calls.filter(
                    (call) => call.table === "redbark_category",
                ),
            ).toHaveLength(1);
        });

        it("rejects oversized or cancelled date selections before reading the feed", async () => {
            const fixture = await cacheFixture(
                Array.from({ length: 10001 }, (_, i) => transaction(i)),
                [],
                [],
            );
            await expect(
                readTransactions("owner", { page: 1, from: "2026-10-01" }),
            ).rejects.toThrow("Too many records");
            expect(fixture.rpc).not.toHaveBeenCalled();
            const cancelled = await cacheFixture([transaction(0)], [], []);
            await expect(
                readTransactions(
                    "owner",
                    { page: 1, from: "2026-10-01" },
                    AbortSignal.abort(),
                ),
            ).rejects.toThrow();
            expect(cancelled.rpc).not.toHaveBeenCalled();
        });

        it("uses the owner's live Redbark catalogue and excludes foreign, retired and group rows", async () => {
            const fixture = await cacheFixture(
                [],
                [],
                [],
                [],
                [],
                [
                    {
                        id: "housing",
                        name: "Housing",
                        user_redbark_id: "01ARZ3NDEKTSV4RRFFQ69G5FA1",
                    },
                    {
                        id: "utilities",
                        name: "Utilities",
                        user_redbark_id: "01ARZ3NDEKTSV4RRFFQ69G5FA1",
                        parent_id: "housing",
                        color: "#C026D3",
                        tabler_icon: "IconBulb",
                    },
                    {
                        id: "old",
                        name: "Retired",
                        user_redbark_id: "01ARZ3NDEKTSV4RRFFQ69G5FA1",
                        archived: true,
                    },
                    {
                        id: "foreign",
                        name: "Private category",
                        user_redbark_id: "foreign-connection",
                    },
                ],
            );
            const filters = {
                page: 1,
                search: "",
                account: "",
                from: "",
                to: "",
            };
            const owner = await readTransactions("owner", filters);
            const newcomer = await readTransactions("new-user", filters);
            expect(newcomer.categories).toEqual([]);
            expect(owner.categories).toEqual([
                expect.objectContaining({
                    name: "Utilities",
                    group: "Housing",
                    colour: "#C026D3",
                    icon: null,
                    tablerIcon: "IconBulb",
                }),
            ]);
            expect(
                fixture.calls.some(
                    (call) => call.table === "transaction_category",
                ),
            ).toBe(false);
            expect(
                fixture.calls.some(
                    (call) =>
                        call.table === "redbark_category" &&
                        call.params.includes("owner"),
                ),
            ).toBe(true);
        });
        it("paginates the full owned history with exact totals and clamps stale last pages", async () => {
            await cacheFixture([
                ...Array.from({ length: 121 }, (_, i) => ({
                    ...transaction(i),
                    date: "2023-09-18",
                })),
                { ...transaction(999), user_redbark_id: "other-user" },
            ]);
            const filters = {
                page: 1,
                limit: 25,
                search: "",
                account: "",
                from: "",
                to: "",
            };
            const first = await readTransactions("owner", filters);
            const second = await readTransactions("owner", {
                ...filters,
                page: 2,
            });
            const last = await readTransactions("owner", {
                ...filters,
                page: 999,
            });
            expect(first).toMatchObject({ total: 121, page: 1, limit: 25 });
            expect(first.transactions).toHaveLength(25);
            expect(second.transactions).toHaveLength(25);
            expect(
                new Set(
                    [...first.transactions, ...second.transactions].map(
                        (row) => row.id,
                    ),
                ).size,
            ).toBe(50);
            expect(last).toMatchObject({ total: 121, page: 5, limit: 25 });
            expect(last.transactions).toHaveLength(21);
        });

        it("loads a full recurring scan page without oversized annotation URLs", async () => {
            const fixture = await cacheFixture(
                Array.from({ length: 500 }, (_, index) => transaction(index)),
            );
            await expect(readSuggestions("owner")).resolves.toMatchObject({
                sampleSize: 500,
                limited: false,
            });
            const lookups = fixture.calls.filter(
                (call) => call.table === "transaction_annotation",
            );
            expect(lookups.length).toBeGreaterThan(1);
            expect(lookups.every((call) => call.parameterBytes < 8000)).toBe(
                true,
            );
            expect(fixture.maxActiveLookups).toBeLessThanOrEqual(4);
            const merchants = fixture.calls.filter(
                (call) => call.table === "merchant",
            );
            expect(merchants).toHaveLength(1);
            expect(merchants[0].params.slice(0, -1)).toEqual(["merchant"]);
        });

        it("issues SHA-512 keys, recognizes old decisions and keeps payment evidence private", async () => {
            vi.useFakeTimers({ toFake: ["Date"] });
            vi.setSystemTime(new Date("2026-10-14T12:00:00Z"));
            try {
                const feed: Row[] = [
                    "2026-08-01",
                    "2026-09-01",
                    "2026-10-01",
                ].map((date, index) => ({
                    ...transaction(index),
                    date,
                    amount: 125_000,
                }));
                await cacheFixture(feed);
                const state = await readSuggestions("owner");
                expect(state.suggestions).toHaveLength(1);
                const group = JSON.stringify([
                    feed[0].user_redbark_id,
                    feed[0].account_id,
                    "AUD",
                    true,
                    "merchant",
                ]);
                const legacyKey = createHash("sha256")
                    .update(group)
                    .digest("hex");
                expect(state.suggestions[0].key).toBe(
                    createHash("sha512").update(group).digest("hex"),
                );
                expect(state.suggestions[0]).not.toHaveProperty("legacyKey");
                expect(state.suggestions[0]).not.toHaveProperty(
                    "seedTransactions",
                );
                expect(state.suggestions[0]).not.toHaveProperty(
                    "incomeSeedVersions",
                );
                mocks.write.mockResolvedValueOnce({ success: true });
                const command = {
                    action: "recurring.accept" as const,
                    key: state.suggestions[0].key,
                };
                await updateTransactions("owner", command);
                expect(mocks.write).toHaveBeenLastCalledWith(
                    "owner",
                    command,
                    expect.objectContaining({
                        direction: "income",
                        legacyKey,
                        incomeSeedVersions: [
                            expect.stringMatching(/^\d+$/),
                            expect.stringMatching(/^\d+$/),
                            expect.stringMatching(/^\d+$/),
                        ],
                        seedTransactions: feed.map((row) => ({
                            connectionId: row.user_redbark_id,
                            accountId: row.account_id,
                            transactionId: row.id,
                        })),
                    }),
                );

                const legacyCommand = { ...command, key: legacyKey };
                mocks.write.mockResolvedValueOnce({ success: true });
                await updateTransactions("owner", legacyCommand);
                expect(mocks.write).toHaveBeenLastCalledWith(
                    "owner",
                    legacyCommand,
                    expect.objectContaining({ key: command.key, legacyKey }),
                );

                await connection`
                    insert into pg_temp.recurring_decision ("user", group_key, decision)
                    values ('owner', ${legacyKey}, 'dismissed')`;
                expect((await readSuggestions("owner")).suggestions).toEqual(
                    [],
                );

                await connection`
                    update pg_temp.recurring_decision set group_key=${command.key}
                    where "user"='owner' and group_key=${legacyKey}`;
                expect((await readSuggestions("owner")).suggestions).toEqual(
                    [],
                );
            } finally {
                vi.useRealTimers();
            }
        });

        it("enriches only the visible date-filtered page and retains annotation ownership with long remote IDs", async () => {
            const feed: Row[] = Array.from({ length: 150 }, (_, index) => ({
                ...transaction(index),
                remote_id: `${index}-${"界".repeat(120)}`,
            }));
            const annotations = feed.map((row) => ({
                user: "owner",
                user_redbark_id: "01ARZ3NDEKTSV4RRFFQ69G5FA1",
                account_id: "01ARZ3NDEKTSV4RRFFQ69G5FA0",
                transaction_id: row.id,
                category: "Utilities",
                note: "My note",
                is_transfer: true,
            }));
            const fixture = await cacheFixture(feed, annotations);
            const result = await readTransactions("owner", {
                page: 1,
                search: "",
                account: "",
                from: "2026-10-01",
                to: "2026-10-01",
            });
            expect(result.transactions).toHaveLength(50);
            expect(
                result.transactions.every(
                    (row) =>
                        row.category === "Utilities" &&
                        row.note === "My note" &&
                        row.isTransfer &&
                        row.categorisedBy === "you",
                ),
            ).toBe(true);
            const lookups = fixture.calls.filter(
                (call) => call.table === "transaction_annotation",
            );
            expect(lookups).toHaveLength(1);
            expect(lookups[0].params.slice(3, -1)).toHaveLength(50);
            expect(
                fixture.calls.filter(
                    (call) => call.table === "redbark_category",
                ),
            ).toHaveLength(1);
            const dateReads = fixture.calls.filter(
                (call) => call.table === "redbark_transaction",
            );
            expect(dateReads).toHaveLength(1);
            expect(dateReads[0].sql).toContain(
                "t.id, t.user_redbark_id, t.account_id, t.date",
            );
            expect(dateReads[0].sql).not.toContain("t.amount");
            expect(dateReads[0].sql).not.toContain("count(");
            expect(result.total).toBe(150);
            expect(
                lookups.every(
                    (call) =>
                        call.parameterBytes < 8000 &&
                        call.params.includes("owner"),
                ),
            ).toBe(true);
        });

        it("does not request merchants when cached transactions have no merchant IDs", async () => {
            const fixture = await cacheFixture([
                {
                    ...transaction(0),
                    merchant_id: null,
                    merchant_name: "Cached merchant",
                },
            ]);
            const result = await readTransactions("owner", {
                page: 1,
                search: "",
                account: "",
                from: "",
                to: "",
            });
            expect(result.transactions[0].merchant).toBe("Cached merchant");
            expect(
                fixture.calls.some((call) => call.table === "merchant"),
            ).toBe(false);
        });

        it("prefers the identified brand and falls back to the transaction merchant name", async () => {
            const feed = [
                {
                    ...transaction(0),
                    merchant_name: "RAW BRAND DESCRIPTOR",
                },
                {
                    ...transaction(1),
                    merchant_id: "unidentified-merchant",
                    merchant_name: "Fallback Merchant",
                },
            ];
            await cacheFixture(
                feed,
                [],
                [
                    {
                        id: "merchant",
                        merchant_name: "Stored merchant",
                        identity: { brand: "Identified Brand" },
                    },
                    {
                        id: "unidentified-merchant",
                        merchant_name: "Stored fallback",
                        identity: { brand: null },
                    },
                ],
            );
            const result = await readTransactions("owner", {
                page: 1,
                search: "",
                account: "",
                from: "",
                to: "",
            });
            expect(result.transactions.map((row) => row.merchant)).toEqual([
                "Identified Brand",
                "Fallback Merchant",
            ]);
        });

        it("returns the category colour and icon for bank, reviewed and rule categories", async () => {
            const categories = [
                {
                    id: "groceries",
                    user_redbark_id: "01ARZ3NDEKTSV4RRFFQ69G5FA1",
                    name: "Groceries",
                    color: " #2f6fed ",
                    icon: " cart ",
                    deleted_at: null,
                },
                {
                    id: "utilities",
                    user_redbark_id: "01ARZ3NDEKTSV4RRFFQ69G5FA1",
                    name: "Utilities",
                    color: "#d97706",
                    icon: "bolt",
                    deleted_at: null,
                },
                {
                    id: "blank",
                    user_redbark_id: "01ARZ3NDEKTSV4RRFFQ69G5FA1",
                    name: "Blank",
                    color: "  ",
                    icon: "",
                    deleted_at: null,
                },
            ];
            await cacheFixture(
                [
                    { ...transaction(0), category_id: "groceries" },
                    {
                        ...transaction(1),
                        description: "ELECTRICITY BILL",
                        category_id: "groceries",
                    },
                    { ...transaction(2), category_id: "blank" },
                    { ...transaction(3), category_id: null },
                ],
                [
                    {
                        user: "owner",
                        user_redbark_id: "01ARZ3NDEKTSV4RRFFQ69G5FA1",
                        account_id: "01ARZ3NDEKTSV4RRFFQ69G5FA0",
                        transaction_id: transaction(3).id,
                        category: "utilities",
                        note: "",
                        is_transfer: false,
                    },
                ],
                undefined,
                categories,
                [
                    {
                        id: "rule",
                        user: "owner",
                        name: "Power",
                        pattern: "electricity",
                        category: "Utilities",
                        direction: "expense",
                        is_transfer: false,
                        enabled: true,
                        created_at: "2026-10-01",
                    },
                ],
            );
            const result = await readTransactions("owner", {
                page: 1,
                search: "",
                account: "",
                from: "",
                to: "",
            });
            expect(
                result.transactions.map((row) => ({
                    category: row.category,
                    categoryColour: row.categoryColour,
                    categoryIcon: row.categoryIcon,
                    categorisedBy: row.categorisedBy,
                })),
            ).toEqual([
                {
                    category: "Groceries",
                    categoryColour: "#2f6fed",
                    categoryIcon: "cart",
                    categorisedBy: "bank",
                },
                {
                    category: "Utilities",
                    categoryColour: "#d97706",
                    categoryIcon: "bolt",
                    categorisedBy: "rule",
                },
                {
                    category: "Blank",
                    categoryColour: null,
                    categoryIcon: null,
                    categorisedBy: "bank",
                },
                {
                    category: "utilities",
                    categoryColour: "#d97706",
                    categoryIcon: "bolt",
                    categorisedBy: "you",
                },
            ]);
        });
    });
});
