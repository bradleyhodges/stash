import assert from "node:assert/strict";
import { test } from "node:test";
import { createClient } from "@supabase/supabase-js";
import { incomeContext, readIncomeState } from "../income/read";
import { readIncomeRecord } from "../records/read-income";
import type { Database } from "../types/supabase";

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

function selectedColumns(select: string) {
    const columns: string[] = [];
    let start = 0,
        depth = 0;
    for (let index = 0; index < select.length; index++) {
        if (select[index] === "(") depth++;
        if (select[index] === ")") depth--;
        if (select[index] === "," && depth === 0) {
            columns.push(select.slice(start, index));
            start = index + 1;
        }
    }
    columns.push(select.slice(start));
    return columns;
}

/** Exercise the real Supabase query serializer and strip unselected columns at the transport boundary. */
function fixture(tables: Record<string, Row[]>, failTable?: string) {
    const calls: URL[] = [];
    const returned: Record<string, number> = {};
    const db = createClient<Database>("https://example.invalid", "test-key", {
        global: {
            fetch: async (input, init) => {
                const url = new URL(String(input));
                calls.push(url);
                assert.ok(init?.signal);
                const table = url.pathname.split("/").at(-1) ?? "";
                if (table === failTable)
                    return new Response(
                        JSON.stringify({
                            code: "XX000",
                            message: "private error",
                        }),
                        { status: 400 },
                    );
                const params = url.searchParams;
                const select = params.get("select") ?? "";
                assert.ok(
                    !select.includes("*"),
                    `Unexpected full-row projection: ${table}`,
                );
                let rows = [...(tables[table] ?? [])];
                if (table === "rental_income" && select.includes("property!")) {
                    rows = rows.flatMap((row) => {
                        const linked = tables.property?.find(
                            (p) =>
                                p.id === row.property_id && p.user === row.user,
                        );
                        return linked &&
                            params.get("property.user") === `eq.${linked.user}`
                            ? [{ ...row, property: linked }]
                            : [];
                    });
                }
                if (table === "employer" && params.has("or")) {
                    const activeOnly = select.includes("employment!");
                    const raw = params.get("or") ?? "";
                    assert.ok(raw.includes('user.eq."owner"'));
                    rows = rows.filter(
                        (row) =>
                            row.user === "owner" ||
                            (row.user === null &&
                                (!activeOnly ||
                                    tables.employment?.some(
                                        (job) =>
                                            job.employer === row.id &&
                                            job.user === "owner" &&
                                            job.deleted_at === null,
                                    ))),
                    );
                    if (activeOnly) {
                        assert.equal(params.get("employment.user"), "eq.owner");
                        assert.equal(
                            params.get("employment.deleted_at"),
                            "is.null",
                        );
                    }
                }
                for (const [column, condition] of params) {
                    if (
                        [
                            "select",
                            "order",
                            "limit",
                            "offset",
                            "or",
                            "employment.user",
                            "employment.deleted_at",
                            "property.user",
                        ].includes(column)
                    )
                        continue;
                    const value = (row: Row) =>
                        column
                            .split(".")
                            .reduce<unknown>(
                                (current, part) =>
                                    current && typeof current === "object"
                                        ? (current as Row)[part]
                                        : undefined,
                                row,
                            );
                    if (condition === "is.null")
                        rows = rows.filter((row) => value(row) === null);
                    else if (condition === "not.is.null")
                        rows = rows.filter((row) => value(row) !== null);
                    else if (condition.startsWith("eq."))
                        rows = rows.filter(
                            (row) => value(row) === condition.slice(3),
                        );
                    else if (condition.startsWith("neq."))
                        rows = rows.filter(
                            (row) => value(row) !== condition.slice(4),
                        );
                    else if (condition.startsWith("in.(")) {
                        const values = condition
                            .slice(4, -1)
                            .split(",")
                            .map((entry) => entry.replaceAll('"', ""));
                        rows = rows.filter((row) =>
                            values.includes(String(value(row))),
                        );
                    } else
                        assert.fail(
                            `Unhandled fixture filter ${column}=${condition}`,
                        );
                }
                const total = rows.length;
                rows.sort(
                    (a, b) =>
                        String(a.id).localeCompare(String(b.id)) *
                        (params.get("order") === "id.desc" ? -1 : 1),
                );
                const from = Number(params.get("offset") ?? 0);
                const limit = Number(params.get("limit") ?? total);
                if (from >= total && from > 0)
                    return new Response(
                        JSON.stringify({
                            code: "PGRST103",
                            message: "Range not satisfiable",
                        }),
                        { status: 416 },
                    );
                rows = rows.slice(from, from + limit).map((row) =>
                    Object.fromEntries(
                        selectedColumns(select).flatMap((column) => {
                            const key = column.split("!")[0];
                            if (column.endsWith("()")) return [];
                            return [[key, row[key]]];
                        }),
                    ),
                );
                returned[table] = (returned[table] ?? 0) + rows.length;
                return new Response(JSON.stringify(rows), {
                    status: 200,
                    headers: {
                        "content-type": "application/json",
                        "content-range": `${from}-${from + rows.length - 1}/${total}`,
                    },
                });
            },
        },
    });
    return { db, calls, returned };
}

test("employment detail fetches only the record, its shared employer, accounts page and selected archived account", async () => {
    const f = fixture({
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
    assert.deepEqual(Object.keys(f.returned).sort(), [
        "employer",
        "employment",
        "redbark_account",
    ]);
    assert.equal(f.returned.employment, 1);
    assert.equal(detail.state.rules.length, 0);
});

test("rental detail retains its archived property while choices exclude archived and foreign rows", async () => {
    const f = fixture({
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
    const f = fixture({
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
        const f = fixture({ employment: [employment(1, extra)] });
        await assert.rejects(
            readIncomeRecord(f.db, "owner", "employment", id(1)),
            { status: 404 },
        );
        assert.equal(f.calls.length, 1);
    }
    for (const extra of [{ user: "other" }, { user: null }]) {
        const f = fixture({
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
    const f = fixture({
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
    assert.equal(f.returned.employment, 2);
    assert.equal(f.returned.redbark_account, 2);
    const jobQueries = f.calls.filter((url) =>
        url.pathname.endsWith("/employment"),
    );
    assert.equal(jobQueries[0].searchParams.get("offset"), "1");
    assert.equal(jobQueries[0].searchParams.get("limit"), "1");
    assert.equal(jobQueries[1].searchParams.get("id"), `in.(${id(1)})`);
    assert.ok(
        f.calls.every(
            (url) =>
                !url.searchParams.get("select")?.includes("stripe_api_key"),
        ),
    );
});

test("out-of-range pages preserve totals and database failures stay visible", async () => {
    const f = fixture({ employment: [employment(1)] });
    const state = await readIncomeState("owner", 500, 1, f.db);
    assert.equal(state.employments.length, 0);
    assert.deepEqual(state.pagination.employments, {
        page: 500,
        limit: 1,
        total: 1,
        hasMore: false,
    });
    const failed = fixture({ employment: [employment(1)] }, "redbark_account");
    await assert.rejects(
        readIncomeRecord(failed.db, "owner", "employment", id(1)),
        /database_XX000/,
    );
});

test("matching context excludes editor collections and salaries but preserves destination identity", async () => {
    const f = fixture({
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
                url.pathname,
            ),
        ),
    );
    const select = f.calls
        .find((url) => url.pathname.endsWith("/employment"))
        ?.searchParams.get("select");
    assert.equal(select, "id,employer,pay_currency,linked_pay_account");
});

test("selected employers use bounded ID batches and never include unrelated private employers", async () => {
    const f = fixture({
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
    const queries = f.calls.filter((url) => url.pathname.endsWith("/employer"));
    assert.equal(queries.length, 2);
    for (const query of queries) {
        const ids = query.searchParams.get("id")?.slice(4, -1).split(",") ?? [];
        assert.ok(ids.length <= 50);
        assert.ok(!ids.includes(id(100)));
    }
    assert.equal(f.returned.employer, 51);
});

test("configuration rejects an oversized rule set instead of silently showing a partial list", async () => {
    const f = fixture({
        income_rule: Array.from({ length: 201 }, (_, index) => rule(index + 1)),
    });
    await assert.rejects(readIncomeState("owner", 1, 1, f.db), { status: 422 });
    assert.equal(f.returned.income_rule, 1);
});
