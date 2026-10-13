import assert from "node:assert/strict";
import { test } from "node:test";
import type { SupabaseClient } from "../server";
import { readLiabilityPerformanceInputs } from "../wealth/liability-performance-read";

test("performance reads complete pages, scopes every source to the owner and takes the latest observed field per day", async () => {
    const queries: Array<{
        table: string;
        filters: Array<[string, string, unknown]>;
        ranges: Array<[number, number]>;
    }> = [];
    const loan = {
        id: "01ARZ3NDEKTSV4RRFFQ69G5FAV",
        user: "owner",
        name: "Loan",
        type: "loan",
        wealth_type: "mortgage",
        currency: "AUD",
        start_balance: 100000,
        wealth_start_balance: 100000,
        current_balance: 90000,
        wealth_interest_rate: 6,
        interest_rate_annum: null,
        wealth_minimum_payment: 600,
        wealth_frequency: "month",
        min_payment_amount: null,
        min_payment_freq: null,
        linked_account: null,
        balance_source: "manual",
        start_date: "2020-01-01",
        end_date: null,
        synced_fields: [],
        rate_type: null,
        repayment_type: null,
        next_payment_date: null,
    };
    const observations = Array.from({ length: 501 }, (_, index) => ({
        id: String(index),
        liability_id: "01ARZ3NDEKTSV4RRFFQ69G5FAV",
        currency: "AUD",
        date: "2026-01-01",
        observed_at: new Date(Date.UTC(2026, 0, 1, 0, 0, index)).toISOString(),
        balance: index === 500 ? 89000 : null,
        interest_rate: index === 499 ? 5.5 : null,
    }));
    observations.push({ ...observations[500], currency: "USD", balance: 123 });
    const data: Record<string, unknown[]> = {
        liability: [
            loan,
            {
                ...loan,
                id: "01ARZ3NDEKTSV4RRFFQ69G5FAW",
                wealth_interest_rate: null,
                wealth_frequency: null,
            },
            {
                ...loan,
                id: "01ARZ3NDEKTSV4RRFFQ69G5FAX",
                wealth_interest_rate: 0,
            },
        ],
        redbark_account: [],
        liability_observation: observations,
        liability_payment: [
            {
                id: "payment",
                liability_id: "01ARZ3NDEKTSV4RRFFQ69G5FAV",
                currency: "AUD",
                date: "2026-01-01",
                principal: 100,
                interest: 10,
                fees: 2,
            },
            {
                id: "other",
                liability_id: "archived",
                date: "2026-01-01",
                principal: 999,
                interest: 0,
                fees: 0,
            },
        ],
        budget_assignment: [
            {
                source_key: "liability:01ARZ3NDEKTSV4RRFFQ69G5FAV",
                extra_monthly_payment: 250.25,
            },
            { source_key: "liability:archived", extra_monthly_payment: 999 },
        ],
    };
    const db = {
        from(table: string) {
            const query = {
                table,
                filters: [] as Array<[string, string, unknown]>,
                ranges: [] as Array<[number, number]>,
            };
            queries.push(query);
            let start = 0,
                end = 499;
            const builder = {
                select() {
                    return builder;
                },
                eq(key: string, value: unknown) {
                    query.filters.push(["eq", key, value]);
                    return builder;
                },
                is(key: string, value: unknown) {
                    query.filters.push(["is", key, value]);
                    return builder;
                },
                lte(key: string, value: unknown) {
                    query.filters.push(["lte", key, value]);
                    return builder;
                },
                like(key: string, value: unknown) {
                    query.filters.push(["like", key, value]);
                    return builder;
                },
                order() {
                    return builder;
                },
                range(from: number, to: number) {
                    start = from;
                    end = to;
                    query.ranges.push([from, to]);
                    return builder;
                },
                abortSignal() {
                    return Promise.resolve({
                        data: (data[table] ?? []).slice(start, end + 1),
                        error: null,
                    });
                },
            };
            return builder;
        },
    } as unknown as SupabaseClient;
    const result = await readLiabilityPerformanceInputs("owner", db);
    assert.equal(result.loans[0].configuredInterestRate, 6);
    assert.equal(result.loans[0].paymentFrequencyKnown, true);
    assert.equal(result.loans[1].configuredInterestRate, null);
    assert.equal(result.loans[1].paymentFrequencyKnown, false);
    assert.equal(result.loans[2].configuredInterestRate, 0);
    assert.deepEqual(result.observations, [
        {
            liabilityId: "01ARZ3NDEKTSV4RRFFQ69G5FAV",
            date: "2026-01-01",
            balance: 89000,
            interestRate: 5.5,
        },
    ]);
    assert.deepEqual(result.monthlyExtras, {
        "01ARZ3NDEKTSV4RRFFQ69G5FAV": 250.25,
    });
    assert.equal(result.payments.length, 1);
    assert.equal(
        queries.filter((query) => query.table === "liability_observation")
            .length,
        2,
    );
    for (const query of queries)
        assert.ok(
            query.filters.some(
                ([operator, key, value]) =>
                    operator === "eq" && key === "user" && value === "owner",
            ),
            query.table,
        );
});
