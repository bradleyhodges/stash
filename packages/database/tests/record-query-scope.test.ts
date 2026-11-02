import assert from "node:assert/strict";
import { afterEach, test } from "node:test";

import {
    closeNativeFixtures,
    nativeTableFixture,
} from "./native-table-fixture";

afterEach(closeNativeFixtures);

import { ownedRecord } from "../records/owned";
import { readRecord } from "../records/read";
import type { Tables } from "../types/supabase";
import { readBankAccountContext, readBankAccounts } from "../wealth/accounts";
import { readAssetLoanOptions } from "../wealth/asset-options";

type Row = Record<string, unknown>;
const observedAt = "2026-10-18T00:00:00Z";
const id = (value: number) => String(value).padStart(26, "0");
const details = {
    payload: {
        lending_rate: "0.0575",
        lending_rates: [],
        loan_details: {
            original_loan_amount: "250000",
            min_instalment_amount: "1200",
            repayment_frequency: "P1M",
        },
        unrelated_provider_metadata: "Not needed by loan calculations",
    },
    observed_at: observedAt,
    deleted_at: null,
};

function account(accountId: string, overrides: Row = {}): Row {
    return {
        id: accountId,
        user: "owner",
        user_redbark_id: id(900),
        user_redbark: { user: "owner" },
        name: "Bank loan",
        nickname: "Mortgage",
        currency: "aud",
        type: "loan",
        institution_name: "Bank",
        institution_logo: "https://example.invalid/bank.png",
        account_number: "1234",
        deleted_at: null,
        redbark_balance: {
            current_amount: -20000000,
            currency: "aud",
            freshness: "fresh",
            observed_at: observedAt,
            deleted_at: null,
        },
        redbark_account_details: details,
        ...overrides,
    };
}

function liability(
    loanId: string,
    overrides: Partial<Tables<"liability">> = {},
): Tables<"liability"> {
    return {
        id: loanId,
        user: "owner",
        name: "Mortgage",
        type: "loan",
        wealth_type: "mortgage",
        currency: "AUD",
        linked_account: null,
        balance_source: "manual",
        start_balance: 250000,
        current_balance: 200000,
        interest_rate_annum: 6,
        min_payment_amount: 1300,
        min_payment_freq: "month",
        synced_fields: [],
        credit_minimum_floor: null,
        credit_minimum_percentage: null,
        start_date: null,
        end_date: null,
        next_payment_date: null,
        rate_type: null,
        repayment_type: null,
        wealth_frequency: null,
        wealth_interest_rate: null,
        wealth_minimum_payment: null,
        wealth_start_balance: null,
        interest_freq: 12,
        accelarated_payment_rate: 0,
        created_at: observedAt,
        modified_at: null,
        deleted_at: null,
        ...overrides,
    };
}

const fixture = nativeTableFixture;

test("account selections use bounded ID batches and retain both ownership predicates", async () => {
    const ids = Array.from({ length: 205 }, (_, index) => id(index));
    const { db, calls } = await fixture({
        redbark_account: [
            ...ids.map((accountId) => account(accountId)),
            account(id(300)),
            account(id(301), { user: "foreign" }),
            account(id(302), { user_redbark: { user: "foreign" } }),
            account(id(303), { deleted_at: observedAt }),
        ],
    });
    const context = await readBankAccountContext("owner", db, [
        ...ids,
        ids[0],
        id(301),
        id(302),
        id(303),
    ]);
    assert.equal(context.accounts.length, 205);
    assert.deepEqual(
        context.accounts.map((row) => row.id),
        [...ids].reverse(),
    );
    assert.equal(calls.length, 3);
    for (const call of calls) {
        assert.ok(call.params.filter((value) => value === "owner").length >= 2);
        assert.match(call.sql, /deleted_at is null/);
        const batch = call.params.find(Array.isArray) as unknown[];
        assert.ok(batch.length <= 100);
        assert.match(call.sql, /loan_details/);
        assert.doesNotMatch(call.sql, /row_to_json\(d\)/);
    }
    assert.equal(context.accounts[0].balance, -200000);
    assert.equal(context.accounts[0].currency, "AUD");
    assert.equal(context.accounts[0].loanTerms?.interestRate, 5.75);
    assert.deepEqual(
        Object.keys(context.detailsByAccount.get(id(0))?.payload ?? {}).sort(),
        ["lending_rate", "lending_rates", "loan_details"],
    );
});

test("empty account selections skip reads and deleted cached details never supply loan terms", async () => {
    const { db, calls } = await fixture({
        redbark_account: [
            account(id(1), {
                redbark_account_details: { ...details, deleted_at: observedAt },
                redbark_balance: { deleted_at: observedAt },
            }),
        ],
    });
    assert.deepEqual(await readBankAccounts("owner", db, []), []);
    assert.equal(calls.length, 0);
    const context = await readBankAccountContext("owner", db, id(1));
    assert.ok(calls[0].params.includes(id(1)));
    assert.equal(context.accounts[0].balance, null);
    assert.equal(context.accounts[0].loanTerms, null);
    assert.equal(context.detailsByAccount.size, 0);
});

test("asset loan choices hydrate only referenced accounts and preserve bank-derived balances and rates", async () => {
    const { db, calls } = await fixture({
        liability: [
            liability(id(1), {
                linked_account: id(40),
                balance_source: "bank",
                synced_fields: ["interestRate"],
            }),
            liability(id(2)),
            liability(id(3), { user: "foreign", linked_account: id(41) }),
            liability(id(4), {
                deleted_at: observedAt,
                linked_account: id(42),
            }),
        ],
        redbark_account: [
            account(id(40)),
            account(id(41)),
            account(id(42)),
            account(id(43)),
        ],
    });
    const loans = await readAssetLoanOptions("owner", db);
    assert.equal(loans.length, 2);
    assert.equal(loans[0].effectiveBalance, 200000);
    assert.equal(loans[0].interestRate, 5.75);
    assert.equal(loans[0].bankLogo, "https://example.invalid/bank.png");
    assert.equal(calls.length, 2);
    assert.deepEqual(calls[1].params.find(Array.isArray), [id(40)]);
    assert.ok(calls[0].params.includes("owner"));
    assert.match(calls[0].sql, /deleted_at[^a-z]+is null/);
    assert.doesNotMatch(calls[0].sql, /select \*/);
});

test("complete loan choices span pages without querying banks for manual liabilities", async () => {
    const { db, calls } = await fixture({
        liability: Array.from({ length: 501 }, (_, index) =>
            liability(id(index)),
        ),
    });
    assert.equal((await readAssetLoanOptions("owner", db)).length, 501);
    assert.equal(calls.length, 2);
    assert.ok(calls.every((call) => call.table === "liability"));
});

test("a liability record retains all account choices needed to change its linked account", async () => {
    const { db, calls } = await fixture({
        liability: [
            liability(id(1), {
                linked_account: id(40),
                balance_source: "bank",
            }),
        ],
        redbark_account: [account(id(40)), account(id(41))],
    });
    const result = await readRecord("owner", "liability", id(1), db);
    assert.equal(result.kind, "liability");
    if (result.kind !== "liability") throw new Error("Unexpected record kind");
    assert.equal(result.accounts.length, 2);
    assert.equal(result.record.effectiveBalance, 200000);
    assert.equal(calls[1].params.some(Array.isArray), false);
});

test("asset detail uses its supplied client for both the owned record and loan choices", async () => {
    const { db, calls } = await fixture({
        other_asset: [
            {
                id: id(1),
                user: "owner",
                name: "Asset",
                currency: "AUD",
                linked_liability: null,
                deleted_at: null,
            },
        ],
        liability: [liability(id(2))],
    });
    const result = await readRecord("owner", "asset", id(1), db);
    assert.equal(result.kind, "asset");
    assert.equal(calls.length, 2);
    assert.ok(calls[0].params.includes(id(1)));
    assert.ok(calls[0].params.includes("owner"));
});

test("bank read failures remain visible to the caller", async () => {
    const { db } = await fixture({}, "redbark_account");
    await assert.rejects(
        () => readBankAccounts("owner", db, [id(1)]),
        /database_XX000/,
    );
});

test("direct record projections omit Stripe synchronization credentials and preserve archived record checks", async () => {
    const { db, calls } = await fixture({
        stripe_connection: [
            {
                id: id(1),
                user: "owner",
                name: "Stripe",
                lease_token: "11111111-1111-4111-8111-111111111111",
                sync_cursor: "private-cursor",
            },
        ],
        budget_allocation: [
            {
                id: id(2),
                user: "owner",
                deleted_at: observedAt,
                name: "Archived allocation",
            },
        ],
    });
    const stripe = await ownedRecord(db, "stripe_connection", "owner", id(1));
    assert.equal(stripe.id, id(1));
    assert.equal("lease_token" in stripe, false);
    assert.equal("sync_cursor" in stripe, false);
    assert.doesNotMatch(calls[0].sql, /select t\.\*|lease_token|sync_cursor/);
    await assert.rejects(
        () => ownedRecord(db, "budget_allocation", "owner", id(2)),
        { status: 404 },
    );
    assert.match(calls[1].sql, /select t\."id",\s*t\."deleted_at"/);
    await assert.rejects(
        () => ownedRecord(db, "stripe_connection", "foreign", id(1)),
        { status: 404 },
    );
});
