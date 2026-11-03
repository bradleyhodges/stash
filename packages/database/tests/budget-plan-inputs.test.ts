import assert from "node:assert/strict";
import { afterEach, test } from "node:test";

import {
    closeNativeFixtures,
    nativeTableFixture,
} from "./native-table-fixture";

afterEach(closeNativeFixtures);

import { DEFAULT_BUDGET_COLUMNS } from "@repo/shared/budget/editor-types";
import { readBudgetEditor, readBudgetRevision } from "../budget/editor-read";
import { loanPayoffDetails } from "../budget/loan-payoff";
import { DEFAULT_PAYDAY_SOURCE } from "../budget/payday-options";
import { readBudgetPlanInputs } from "../budget/plan-inputs";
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

const client = nativeTableFixture;

test("plan inputs read complete source pages and only referenced, permitted employer names", async () => {
    const jobs = Array.from({ length: 51 }, (_, i) => ({
        id: `job-${i}`,
        employer: id(i),
        user: "owner",
        deleted_at: null,
    }));
    const fixture = await client({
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
    const employers = fixture.calls.filter((call) => call.table === "employer");
    assert.equal(employers.length, 4);
    for (const call of employers) {
        assert.match(call.sql, /t\."user" (?:= \$\d+|is null)/);
        assert.match(call.sql, /t\."id" = any/);
        assert.doesNotMatch(call.sql, /deleted_at/);
    }
    const budgets = fixture.calls.filter((call) => call.table === "budget");
    assert.deepEqual(
        budgets.map((call) => call.params.at(-1)),
        [0, 500],
    );
    assert.equal(fixture.calls.length, 14);
    for (const call of fixture.calls) {
        assert.match(call.sql, /order by/i);
        assert.ok(call.params.includes(500));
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
    const fixture = await client({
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
    const call = fixture.calls.find((call) => call.table === "rental_income");
    assert.match(call?.sql ?? "", /join stash\."property"/);
    assert.match(call?.sql ?? "", /"property"\."user" = \$\d+/);
    assert.match(call?.sql ?? "", /"property"\."deleted_at" is null/);
    assert.equal(
        fixture.calls.some((call) => call.table === "property"),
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
    const fixture = await client({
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
    assert.equal(
        Date.parse(payoff.observedAt ?? ""),
        Date.parse("2026-10-18T00:00:00Z"),
    );
    assert.equal(
        fixture.calls.some((call) => call.table === "redbark_account_details"),
        false,
    );
    const call = fixture.calls.find((call) => call.table === "redbark_account");
    assert.match(call?.sql ?? "", /loan_details/);
    assert.doesNotMatch(call?.sql ?? "", /row_to_json\(d\)/);
});

test("editor defaults and revision checks use the same owner without rereading order arrays", async () => {
    const fixture = await client();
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
    assert.match(fixture.calls[1]?.sql ?? "", /select t\."revision" from/);
    for (const url of fixture.calls) assert.equal(url.params[0], "owner");
    const saved = await client({
        budget_editor_state: [{ user: "owner", revision: "new-revision" }],
    });
    assert.equal(await readBudgetRevision(saved.db, "owner"), "new-revision");
});

test("input and revision database failures remain visible", async () => {
    const inputs = await client({}, "budget");
    await assert.rejects(
        readBudgetPlanInputs(inputs.db, "owner"),
        /database_XX000/,
    );
    const editor = await client({}, "budget_editor_state");
    await assert.rejects(
        readBudgetRevision(editor.db, "owner"),
        /database_XX000/,
    );
});
