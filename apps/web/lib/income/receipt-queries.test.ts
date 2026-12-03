import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ page: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@repo/database/drizzle/query", async (original) => ({
    ...(await original<typeof import("@repo/database/drizzle/query")>()),
    queryDtoPage: mocks.page,
}));

import type { DatabaseClient } from "@repo/database/drizzle/client";
import { PgDialect } from "@repo/database/drizzle/query";
import {
    assignmentsByIds,
    bankCandidates,
    stripeCandidates,
} from "@repo/database/income/receipts";

const db = {} as DatabaseClient;
const query = {
    from: "2026-10-01",
    to: "2026-10-02",
    provider: "bank" as const,
    mode: "live" as const,
    page: 1,
    limit: 100,
};
const bank = {
    id: "transaction",
    user_redbark_id: "connection",
    account_id: "account",
    date: "2026-10-01",
    description: "Rent",
    merchant_name: null,
    amount: -20000,
    currency: "AUD",
    observed_at: "2026-10-02",
    redbark_account: {
        name: "Account",
        nickname: null,
        institution_logo: null,
    },
    redbark_category: null,
    merchant: null,
};
beforeEach(() => {
    vi.resetAllMocks();
    mocks.page.mockResolvedValue({ data: [], error: null, count: null });
});
describe("native receipt query boundaries", () => {
    it("retains owner joins, live accounts, posted rows and the database debit filter", async () => {
        mocks.page
            .mockResolvedValueOnce({ data: [bank], error: null })
            .mockResolvedValueOnce({ data: [], error: null });
        const candidates = await bankCandidates(db, "owner", {
            ...query,
            bankView: "debits",
            currency: "AUD",
        });
        expect(candidates[0]).toMatchObject({
            amount: -200,
            kind: "refund",
            date: "2026-10-01",
        });
        const statement = new PgDialect().sqlToQuery(
            mocks.page.mock.calls[0][1],
        );
        expect(statement.sql).toContain(
            'a."user"=$1 and a.is_livemode=$2 and u."user"=$3',
        );
        expect(statement.params.slice(0, 3)).toEqual(["owner", true, "owner"]);
        expect(statement.sql).toContain(
            "a.deleted_at is null and t.deleted_at is null and t.status='posted'",
        );
        expect(statement.sql).toContain("and t.amount<0");
        expect(statement.sql).toContain("t.currency ilike");
        expect(statement.params).toContain("AUD");
    });
    it("keeps reversals and unavailable amounts eligible for reconciliation", async () => {
        await bankCandidates(db, "owner", query);
        const statement = new PgDialect().sqlToQuery(
            mocks.page.mock.calls[0][1],
        );
        expect(statement.sql).toContain("(t.amount<>0 or t.amount is null)");
        expect(statement.sql).not.toContain("and t.amount>0");
    });
    it("parameterizes annotation batches and keeps the composite identity order", async () => {
        const ids = Array.from({ length: 41 }, (_, i) => `id-${i}`);
        await assignmentsByIds(db, "owner", "transaction_annotation", [
            ...ids,
            ids[0],
        ]);
        expect(mocks.page).toHaveBeenCalledTimes(2);
        const statements = mocks.page.mock.calls.map(([, statement]) =>
            new PgDialect().sqlToQuery(statement),
        );
        for (const statement of statements) {
            expect(statement.sql).toContain(
                'from stash.transaction_annotation where "user"=$1',
            );
            expect(statement.params[0]).toBe("owner");
            expect(statement.sql).toContain(
                "order by transaction_id,account_id,user_redbark_id",
            );
        }
        expect(
            statements.flatMap((statement) => statement.params.slice(1)),
        ).toEqual(ids);
    });
    it("loads old original Stripe payments only through the same owned live connection boundary", async () => {
        const stripe = {
            id: "refund",
            connection_id: "stripe",
            date: "2026-10-02T00:00:00Z",
            description: "Rent refund",
            customer_id: null,
            metadata: {},
            currency: "AUD",
            amount: -10000,
            fee: 0,
            net: -10000,
            type: "refund",
            source_id: "refund-source",
            related_source_id: "charge-source",
            observed_at: "2026-10-02",
            stripe_connection: {
                user: "owner",
                name: "Stripe",
                livemode: true,
            },
        };
        mocks.page
            .mockResolvedValueOnce({ data: [stripe], error: null })
            .mockResolvedValueOnce({
                data: [
                    {
                        ...stripe,
                        id: "charge",
                        date: "2026-09-01T00:00:00Z",
                        amount: 50000,
                        net: 50000,
                        type: "charge",
                        source_id: "charge-source",
                        related_source_id: null,
                    },
                ],
                error: null,
            });
        const candidates = await stripeCandidates(db, "owner", {
            ...query,
            provider: "stripe",
        });
        expect(candidates[0]).toMatchObject({
            amount: -100,
            relatedSource: { connectionId: "stripe", transactionId: "charge" },
        });
        const original = new PgDialect().sqlToQuery(
            mocks.page.mock.calls[1][1],
        );
        expect(original.sql).toContain(
            't."user"=$1 and c."user"=$2 and c.livemode=$3',
        );
        expect(original.params).toEqual([
            "owner",
            "owner",
            true,
            "charge-source",
        ]);
        expect(original.sql).toContain("t.type in ('charge','payment')");
        expect(original.sql).not.toContain("t.date>=");
    });
});
