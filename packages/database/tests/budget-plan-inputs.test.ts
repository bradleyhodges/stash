import assert from "node:assert/strict";
import { test } from "node:test";
import { createClient } from "@supabase/supabase-js";
import { readBudgetEditor, readBudgetRevision } from "../budget/editor-read";
import { DEFAULT_BUDGET_COLUMNS } from "../budget/editor-types";
import { loanPayoffDetails } from "../budget/loan-payoff";
import { DEFAULT_PAYDAY_SOURCE } from "../budget/payday-options";
import { readBudgetPlanInputs } from "../budget/plan-inputs";
import type { Database } from "../types/supabase";
import { liabilityDto } from "../wealth/read";

type FixtureRow = Record<string, unknown>;
const id = (value: number) => String(value).padStart(26, "0");
const budget = (id: string, user = "owner"): FixtureRow => ({
    id,
    user,
    deleted_at: null,
    name: "Bill",
    direction: "expense",
    amount: 20,
    currency: "AUD",
    frequency: "month",
    next_due: "2026-10-01",
});

function client(
    tables: Record<string, FixtureRow[]> = {},
    errorTable?: string,
) {
    const calls: URL[] = [];
    const db = createClient<Database>("https://example.invalid", "test-key", {
        global: {
            fetch: async (input, init) => {
                const url = new URL(String(input));
                calls.push(url);
                assert.ok(init?.signal);
                const table = url.pathname.split("/").at(-1) ?? "";
                if (table === errorTable)
                    return Response.json(
                        { code: "XX000", message: "Fixture failure" },
                        { status: 400 },
                    );
                let rows = [...(tables[table] ?? [])];
                for (const [key, filter] of url.searchParams) {
                    if (["select", "order", "offset", "limit"].includes(key))
                        continue;
                    rows = rows.filter((row) => {
                        const value = key
                            .split(".")
                            .reduce<unknown>(
                                (current, part) =>
                                    current && typeof current === "object"
                                        ? (current as FixtureRow)[part]
                                        : undefined,
                                row,
                            );
                        if (filter.startsWith("eq."))
                            return String(value) === filter.slice(3);
                        if (filter === "is.null") return value === null;
                        if (filter.startsWith("in.("))
                            return filter
                                .slice(4, -1)
                                .split(",")
                                .includes(String(value));
                        return assert.fail(
                            `Unhandled fixture filter ${key}=${filter}`,
                        );
                    });
                }
                const offset = Number(url.searchParams.get("offset") ?? 0);
                const limit = Number(url.searchParams.get("limit") ?? 500);
                return Response.json(rows.slice(offset, offset + limit));
            },
        },
    });
    return { db, calls };
}

test("plan inputs read complete source pages and only referenced, permitted employer names", async () => {
    const jobs = Array.from({ length: 51 }, (_, i) => ({
        id: `job-${i}`,
        employer: id(i),
        user: "owner",
        deleted_at: null,
    }));
    const fixture = client({
        budget: [
            ...Array.from({ length: 501 }, (_, i) => budget(`budget-${i}`)),
            budget("foreign", "other"),
            { ...budget("deleted"), deleted_at: "2026-01-01" },
        ],
        employment: jobs,
        employer: [
            ...jobs.map((job, i) => ({
                id: job.employer,
                user: i % 2 ? null : "owner",
                legal_name: `Employer ${i}`,
                au_abn: null,
                domain: null,
                deleted_at: "2020-01-01",
            })),
            { id: "unrelated", user: null, legal_name: "Unrelated" },
            { id: id(0), user: "other", legal_name: "Foreign" },
        ],
    });
    const inputs = await readBudgetPlanInputs(fixture.db, "owner");
    assert.equal(inputs.budgets.length, 501);
    assert.equal(inputs.jobs.length, 51);
    assert.equal(inputs.employers.length, 51);
    assert.equal(
        inputs.employers.some((row) => row.legalName === "Foreign"),
        false,
    );
    const employers = fixture.calls.filter((url) =>
        url.pathname.endsWith("/employer"),
    );
    assert.equal(employers.length, 4);
    for (const url of employers) {
        assert.ok(
            ["eq.owner", "is.null"].includes(
                url.searchParams.get("user") ?? "",
            ),
        );
        assert.ok(url.searchParams.get("id")?.startsWith("in.("));
        assert.equal(url.searchParams.has("deleted_at"), false);
    }
    const budgets = fixture.calls.filter((url) =>
        url.pathname.endsWith("/budget"),
    );
    assert.deepEqual(
        budgets.map((url) => url.searchParams.get("offset")),
        ["0", "500"],
    );
    assert.equal(fixture.calls.length, 14);
    for (const url of fixture.calls) {
        assert.equal(url.searchParams.get("select")?.includes("*"), false);
        assert.ok(url.searchParams.get("order"));
        assert.equal(url.searchParams.get("limit"), "500");
        assert.ok(
            url.searchParams.get("user") === "eq.owner" ||
                url.searchParams.get("user") === "is.null" ||
                url.searchParams.get("user_redbark.user") === "eq.owner",
        );
    }
});

test("rental property joins exclude foreign and archived properties without loading the property collection", async () => {
    const rental = (id: string, owner: string, deletedAt: string | null) => ({
        id,
        user: "owner",
        deleted_at: null,
        property_id: `property-${id}`,
        property: { name: id, user: owner, deleted_at: deletedAt },
    });
    const fixture = client({
        rental_income: [
            rental("current", "owner", null),
            rental("foreign", "other", null),
            rental("archived", "owner", "2026-01-01"),
        ],
    });
    const inputs = await readBudgetPlanInputs(fixture.db, "owner");
    assert.deepEqual(
        inputs.rentals.map((row) => row.id),
        ["current"],
    );
    const url = fixture.calls.find((call) =>
        call.pathname.endsWith("/rental_income"),
    );
    assert.match(
        url?.searchParams.get("select") ?? "",
        /property!rental_income_property_id_fkey!inner\(name\)/,
    );
    assert.equal(url?.searchParams.get("property.user"), "eq.owner");
    assert.equal(url?.searchParams.get("property.deleted_at"), "is.null");
    assert.equal(
        fixture.calls.some((call) => call.pathname.endsWith("/property")),
        false,
    );
    assert.equal(fixture.calls.length, 9);
});

test("projected account terms supply identical synced repayment and payoff inputs in one read", async () => {
    const loan = {
        id: "01ARZ3NDEKTSV4RRFFQ69G5FAV",
        user: "owner",
        deleted_at: null,
        name: "Loan",
        type: "loan",
        wealth_type: "mortgage",
        currency: "AUD",
        wealth_start_balance: 100000,
        start_balance: 100000,
        current_balance: 90000,
        wealth_interest_rate: 7,
        interest_rate_annum: null,
        wealth_minimum_payment: 700,
        min_payment_amount: null,
        wealth_frequency: "month",
        min_payment_freq: null,
        linked_account: id(100),
        balance_source: "bank",
        start_date: "2020-01-01",
        end_date: null,
        next_payment_date: null,
        rate_type: null,
        repayment_type: null,
        credit_minimum_percentage: null,
        credit_minimum_floor: null,
        synced_fields: ["interestRate", "minimumPayment"],
    };
    const fixture = client({
        liability: [loan],
        redbark_account: [
            {
                id: id(100),
                user: "owner",
                deleted_at: null,
                user_redbark: { user: "owner" },
                name: "Mortgage",
                nickname: null,
                type: "loan",
                currency: "AUD",
                institution_name: "Lender",
                institution_logo: null,
                account_number: "1234",
                redbark_balance: {
                    current_amount: -9000000,
                    currency: "AUD",
                    freshness: "fresh",
                    observed_at: "2026-10-18T00:00:00Z",
                    deleted_at: null,
                },
                redbark_account_details: {
                    loan_details: {
                        min_instalment_amount: "600.00",
                        repayment_frequency: "P1M",
                        offset_account_enabled: true,
                    },
                    lending_rate: "0.06",
                    lending_rates: [{ rate: "0.06", rate_type: "VARIABLE" }],
                    observed_at: "2026-10-18T00:00:00Z",
                    deleted_at: null,
                },
            },
        ],
    });
    const inputs = await readBudgetPlanInputs(fixture.db, "owner");
    const debt = inputs.debts[0];
    assert.ok(debt);
    const dto = liabilityDto(debt, inputs.accounts);
    assert.equal(dto.interestRate, 6);
    assert.equal(dto.minimumPayment, 600);
    assert.equal(dto.effectiveBalance, 90000);
    const details = inputs.detailsByAccount.get(id(100));
    const payoff = loanPayoffDetails(
        dto,
        details?.payload,
        details?.observedAt,
    );
    assert.equal(payoff.offsetEnabled, true);
    assert.equal(payoff.annualRate, 0.06);
    assert.equal(payoff.minimumMonthlyPayment, 600);
    assert.equal(payoff.observedAt, "2026-10-18T00:00:00Z");
    assert.equal(
        fixture.calls.some((url) =>
            url.pathname.endsWith("/redbark_account_details"),
        ),
        false,
    );
    const url = fixture.calls.find((call) =>
        call.pathname.endsWith("/redbark_account"),
    );
    assert.match(
        url?.searchParams.get("select") ?? "",
        /loan_details:payload->loan_details/,
    );
    assert.doesNotMatch(url?.searchParams.get("select") ?? "", /\(payload[,)]/);
});

test("editor defaults and revision checks use the same owner without rereading order arrays", async () => {
    const fixture = client();
    assert.deepEqual(await readBudgetEditor(fixture.db, "owner"), {
        revision: "initial",
        categoryOrder: [],
        itemOrder: [],
        showCategoryTotals: false,
        showCents: true,
        paydaySource: DEFAULT_PAYDAY_SOURCE,
        visibleColumns: DEFAULT_BUDGET_COLUMNS,
    });
    assert.equal(await readBudgetRevision(fixture.db, "owner"), "initial");
    assert.equal(fixture.calls[1]?.searchParams.get("select"), "revision");
    for (const url of fixture.calls)
        assert.equal(url.searchParams.get("user"), "eq.owner");
    const saved = client({
        budget_editor_state: [{ user: "owner", revision: "new-revision" }],
    });
    assert.equal(await readBudgetRevision(saved.db, "owner"), "new-revision");
});

test("input and revision database failures remain visible", async () => {
    const inputs = client({}, "budget");
    await assert.rejects(
        readBudgetPlanInputs(inputs.db, "owner"),
        /database_XX000/,
    );
    const editor = client({}, "budget_editor_state");
    await assert.rejects(
        readBudgetRevision(editor.db, "owner"),
        /database_XX000/,
    );
});
