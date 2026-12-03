import assert from "node:assert/strict";
import { afterEach, test } from "node:test";

import {
    closeNativeFixtures,
    nativeTableFixture,
} from "./native-table-fixture";

afterEach(closeNativeFixtures);

import { incomeContext, readIncomeState } from "../income/read";
import { bankCandidates } from "../income/receipts";
import { readIncomeRecord } from "../records/read-income";

type Row = Record<string, unknown>;
const id = (value: number) => String(value).padStart(26, "0");
const employer = (value: number, extra: Row = {}): Row => ({
    id: id(value),
    user: "owner",
    deleted_at: null,
    legal_name: `Employer ${value}`,
    domain: "example.com",
    au_abn: null,
    ...extra,
});
const employment = (value: number, extra: Row = {}): Row => ({
    id: id(value),
    user: "owner",
    deleted_at: null,
    employer: null,
    type: "full",
    status: "employed",
    start_date: "2026-01-01",
    resign_date: null,
    end_date: null,
    annual_salary: 100000,
    net_pay: 3000,
    next_pay_date: "2026-10-20",
    pay_currency: "aud",
    pay_frequency: "2w",
    pay_day_of_week: 1,
    pay_day_of_month: null,
    pay_day_of_month_2: null,
    annual_bonus_amount: null,
    annual_bonus_percent: null,
    annual_bonus_pay_frequency: null,
    au_super_percent: 12,
    au_tax_no_taxfree_threshold: false,
    linked_pay_account: null,
    pro_rata_casual_hours: null,
    pro_rata_casual_unit: null,
    pro_rata_casual_period: null,
    au_salary_sacrifice_amount: null,
    au_salary_sacrifice_frequency: null,
    au_voluntary_super_amount: null,
    ...extra,
});
const property = (value: number, extra: Row = {}): Row => ({
    id: id(value),
    user: "owner",
    deleted_at: null,
    name: `Property ${value}`,
    currency: "AUD",
    ...extra,
});
const account = (value: number, extra: Row = {}): Row => ({
    id: id(value),
    user: "owner",
    deleted_at: null,
    name: `Account ${value}`,
    nickname: null,
    currency: "aud",
    institution_name: "Bank",
    institution_logo: null,
    user_redbark_id: id(9000),
    user_redbark: { user: "owner" },
    ...extra,
});
const rental = (value: number, extra: Row = {}): Row => ({
    id: id(value),
    user: "owner",
    deleted_at: null,
    name: `Rental ${value}`,
    property_id: id(1),
    amount: 500,
    currency: "AUD",
    frequency: "week",
    start_date: "2026-01-01",
    end_date: null,
    next_due: "2026-10-20",
    linked_account: null,
    ...extra,
});
const rule = (value: number, extra: Row = {}): Row => ({
    id: id(value),
    user: "owner",
    deleted_at: null,
    name: "Rent",
    provider: "bank",
    field: "description",
    metadata_key: null,
    match: "contains",
    pattern: "rent",
    connection_id: null,
    account_id: null,
    target_type: "rental",
    target_id: id(1),
    enabled: true,
    ...extra,
});

/** Exercise native scoped SQL against transaction-local fixture tables. */
const fixture = nativeTableFixture;

test("employment detail fetches only the record, its shared employer, accounts page and selected archived account", async () => {
    const f = await fixture({
        employment: Array.from({ length: 250 }, (_, index) =>
            employment(
                index + 1,
                index === 0
                    ? { employer: id(1), linked_pay_account: id(1) }
                    : {},
            ),
        ),
        employer: [employer(1, { user: null }), employer(2, { user: "other" })],
        redbark_account: [
            account(1, { deleted_at: "2026-10-01" }),
            ...Array.from({ length: 150 }, (_, index) => account(index + 2)),
            account(999, { user_redbark: { user: "other" } }),
        ],
        income_rule: [rule(1)],
        property: [property(1)],
        rental_income: [rental(1)],
    });
    const detail = await readIncomeRecord(f.db, "owner", "employment", id(1));
    assert.equal(detail.kind, "employment");
    if (detail.kind !== "employment") return;
    assert.equal(detail.record.employer?.shared, true);
    assert.equal(detail.state.accounts.length, 100);
    assert.equal(detail.state.pagination.accounts.total, 150);
    assert.equal(detail.state.pagination.accounts.hasMore, true);
    assert.equal(detail.state.references.accounts[0]?.name, "Account 1");
    assert.equal(detail.state.references.accounts[0]?.institutionLogo, null);
    assert.equal(f.calls.length, 4);
    assert.deepEqual([...new Set(f.calls.map((call) => call.table))].sort(), [
        "employer",
        "employment",
        "redbark_account",
    ]);
    assert.equal(detail.state.rules.length, 0);
});

test("rental detail retains its archived property while choices exclude archived and foreign rows", async () => {
    const f = await fixture({
        rental_income: [rental(1)],
        property: [
            property(1, { deleted_at: "2026-10-01" }),
            property(2),
            property(3, { user: "other" }),
        ],
        redbark_account: [
            account(1),
            account(2, { user: "other" }),
            account(3, { user_redbark: { user: "other" } }),
        ],
    });
    const detail = await readIncomeRecord(f.db, "owner", "rental", id(1));
    assert.equal(detail.kind, "rental");
    if (detail.kind !== "rental") return;
    assert.equal(detail.record.propertyName, "Property 1");
    assert.deepEqual(
        detail.state.properties.map((row) => row.id),
        [id(2)],
    );
    assert.deepEqual(
        detail.state.references.properties.map((row) => row.id),
        [id(1)],
    );
    assert.deepEqual(
        detail.state.accounts.map((row) => row.id),
        [id(1)],
    );
    assert.equal(f.calls.length, 4);
});

test("employment editing retains its archived employer without opening the standalone archived record", async () => {
    const f = await fixture({
        employment: [employment(1, { employer: id(1) })],
        employer: [employer(1, { deleted_at: "2026-10-01" })],
    });
    const detail = await readIncomeRecord(f.db, "owner", "employment", id(1));
    assert.equal(detail.kind, "employment");
    if (detail.kind !== "employment") return;
    assert.equal(detail.record.employer?.id, id(1));
    assert.equal(detail.state.references.employers[0]?.legalName, "Employer 1");
    await assert.rejects(readIncomeRecord(f.db, "owner", "employer", id(1)), {
        status: 404,
    });
});

test("foreign and archived details stop before reading choices; unreferenced shared employers stay unavailable", async () => {
    for (const extra of [{ user: "other" }, { deleted_at: "2026-10-01" }]) {
        const f = await fixture({ employment: [employment(1, extra)] });
        await assert.rejects(
            readIncomeRecord(f.db, "owner", "employment", id(1)),
            { status: 404 },
        );
        assert.equal(f.calls.length, 1);
    }
    for (const extra of [{ user: "other" }, { user: null }]) {
        const f = await fixture({
            employer: [employer(1, extra)],
            employment: [employment(1, { user: "other", employer: id(1) })],
        });
        await assert.rejects(
            readIncomeRecord(f.db, "owner", "employer", id(1)),
            { status: 404 },
        );
    }
});

test("income pages fetch only the page and rule-selected archived destinations", async () => {
    const f = await fixture({
        employment: [
            employment(1, {
                employer: id(1),
                deleted_at: "2026-10-01",
                linked_pay_account: id(1),
            }),
            employment(2),
            employment(3),
            employment(4),
            employment(99, { user: "other" }),
        ],
        employer: [
            employer(1),
            employer(2, { user: null }),
            employer(3, { user: null }),
            employer(4, { user: "other" }),
        ],
        rental_income: [rental(1, { deleted_at: "2026-10-01" }), rental(2)],
        property: [property(1, { deleted_at: "2026-10-01" }), property(2)],
        income_rule: [
            rule(1, { target_type: "employment", target_id: id(1) }),
            rule(2, { target_id: id(1) }),
        ],
        redbark_account: [
            account(1, { deleted_at: "2026-10-01" }),
            account(2),
            account(3),
        ],
    });
    const state = await readIncomeState("owner", 2, 1, f.db);
    assert.deepEqual(
        state.employments.map((row) => row.id),
        [id(3)],
    );
    assert.deepEqual(
        state.references.employments.map((row) => row.id),
        [id(1)],
    );
    assert.equal(state.references.employments[0]?.employerName, "Employer 1");
    assert.deepEqual(
        state.references.accounts.map((row) => row.id),
        [id(1)],
    );
    assert.equal(state.pagination.employments.total, 3);
    const jobQueries = f.calls.filter((url) => url.table === "employment");
    assert.equal(jobQueries[0].params.at(-1), 1);
    assert.equal(jobQueries[0].params.at(-2), 1);
    assert.ok(
        jobQueries[1].params.some(
            (value) => Array.isArray(value) && value.includes(id(1)),
        ),
    );
    assert.ok(
        f.calls.every(
            (url) =>
                !url.sql
                    .slice(0, url.sql.indexOf(" from "))
                    .includes("stripe_api_key"),
        ),
    );
});

test("out-of-range pages preserve totals and database failures stay visible", async () => {
    const f = await fixture({ employment: [employment(1)] });
    const state = await readIncomeState("owner", 500, 1, f.db);
    assert.equal(state.employments.length, 0);
    assert.deepEqual(state.pagination.employments, {
        page: 500,
        limit: 1,
        total: 1,
        hasMore: false,
    });
    const failed = await fixture(
        { employment: [employment(1)] },
        "redbark_account",
    );
    await assert.rejects(
        readIncomeRecord(failed.db, "owner", "employment", id(1)),
        /database_XX000/,
    );
});

test("matching context excludes editor collections and salaries but preserves destination identity", async () => {
    const f = await fixture({
        employment: [
            employment(1, { employer: id(1), deleted_at: "2026-10-01" }),
        ],
        employer: [employer(1)],
        rental_income: [rental(1)],
        property: [property(1, { deleted_at: "2026-10-01" })],
        redbark_account: [account(1)],
        income_rule: [rule(1)],
    });
    const context = await incomeContext(f.db, "owner");
    assert.equal(context.employmentDtos[0]?.employer?.domain, "example.com");
    assert.equal(context.employmentDtos[0]?.employerId, id(1));
    assert.equal(context.rentalDtos[0]?.propertyName, "Property 1");
    assert.equal(context.rentalDtos[0]?.propertyId, id(1));
    assert.equal(f.calls.length, 4);
    assert.ok(
        !f.calls.some((url) =>
            /redbark_account|stripe_connection|user_preferences/.test(
                url.table,
            ),
        ),
    );
    const selected =
        f.calls.find((call) => call.table === "employment")?.sql ?? "";
    assert.ok(!selected.includes("annual_salary"));
});

test("selected employers use bounded ID batches and never include unrelated private employers", async () => {
    const f = await fixture({
        employment: Array.from({ length: 51 }, (_, index) =>
            employment(index + 1, { employer: id(index + 1) }),
        ),
        employer: [
            ...Array.from({ length: 51 }, (_, index) => employer(index + 1)),
            employer(100),
        ],
    });
    const context = await incomeContext(f.db, "owner");
    assert.equal(context.employmentDtos.length, 51);
    const queries = f.calls.filter((url) => url.table === "employer");
    assert.equal(queries.length, 2);
    for (const query of queries) {
        const ids = query.params.find(Array.isArray) ?? [];
        assert.ok(ids.length <= 50);
        assert.ok(!ids.includes(id(100)));
    }
});

test("configuration rejects an oversized rule set instead of silently showing a partial list", async () => {
    const f = await fixture({
        income_rule: Array.from({ length: 201 }, (_, index) => rule(index + 1)),
    });
    await assert.rejects(readIncomeState("owner", 1, 1, f.db), { status: 422 });
});

test("bank receipts stay in the requested account mode", async () => {
    const f = await fixture({
        redbark_transaction: [true, false].map((isLivemode, index) => ({
            id: id(index + 1),
            account_id: id(index + 11),
            user_redbark_id: id(21),
            user_redbark: { user: "owner" },
            redbark_account: {
                user: "owner",
                is_livemode: isLivemode,
                name: "Payments",
            },
            amount: 5000,
            date: "2026-10-09T03:00:00Z",
            currency: "AUD",
            status: "posted",
        })),
    });
    const query = {
        from: "2026-10-09",
        to: "2026-10-09",
        provider: "bank" as const,
        page: 1,
        limit: 100,
    };

    const live = await bankCandidates(f.db, "owner", {
        ...query,
        mode: "live",
    });
    const testMode = await bankCandidates(f.db, "owner", {
        ...query,
        mode: "test",
    });
    assert.deepEqual(
        live.map((row) => row.source.transactionId),
        [id(1)],
    );
    assert.deepEqual(
        testMode.map((row) => row.source.transactionId),
        [id(2)],
    );
});
