import assert from "node:assert/strict";
import { after, afterEach, mock, test } from "node:test";

import { DomainError } from "../../../../../../packages/database/query.ts";

let scenario;
const transactionUrl = new URL(
    "../../../../../../packages/database/transaction.ts",
    import.meta.url,
);
const snapshotUrl = new URL(
    "../../../../../../packages/database/wealth/snapshots.ts",
    import.meta.url,
);
const currencyUrl = new URL(
    "../../../../../../packages/database/instance-config/currency.ts",
    import.meta.url,
);
const { wealthToday } = await import(
    "../../../../../../packages/database/wealth/reporting-date.ts"
);

mock.module(transactionUrl, {
    exports: {
        inTransaction: async (work, isolation) => {
            scenario.transactions++;
            assert.equal(isolation, "repeatable read");
            const sql = async (strings, ...values) => {
                const query = strings.join("?");
                scenario.queries.push({ query, values });
                if (query.includes('select u.id from stash."user"')) {
                    scenario.afterSelection?.();
                    const owner = scenario.owners.shift();

                    return owner ? [{ id: owner }] : [];
                }
                if (query.includes("advisory_xact_lock")) {
                    return [{ acquired: !scenario.busy.includes(values[0]) }];
                }
                if (query.includes("insert into stash.wealth_snapshot_job")) {
                    scenario.jobs.push(values);

                    return [];
                }
                throw new Error(`Unexpected query: ${query}`);
            };
            sql.savepoint = async (capture) => {
                try {
                    const result = await capture(sql);
                    scenario.savepointsCommitted++;

                    return result;
                } catch (error) {
                    scenario.savepointsRolledBack++;
                    throw error;
                }
            };
            try {
                const result = await work(sql);
                scenario.committed++;

                return result;
            } catch (error) {
                scenario.rolledBack++;
                throw error;
            }
        },
    },
});
mock.module(snapshotUrl, {
    exports: {
        wealthToday,
        captureSnapshot: async (_sql, user, date, options) => {
            scenario.captures.push({ user, date, options });
            scenario.duringCapture?.();
            if (scenario.failures[user]) throw scenario.failures[user];

            return "snapshot-id";
        },
    },
});
mock.module(currencyUrl, {
    exports: {
        readReportingCurrencyInTransaction: async () => scenario.currency,
    },
});

const { captureDailySnapshots } = await import(
    "../../../../../../packages/database/wealth/jobs.ts"
);
after(() => mock.reset());
afterEach(() => mock.timers.reset());

function setup(overrides = {}) {
    scenario = {
        currency: "AUD",
        owners: ["owner-a"],
        busy: [],
        failures: {},
        queries: [],
        jobs: [],
        captures: [],
        transactions: 0,
        committed: 0,
        rolledBack: 0,
        savepointsCommitted: 0,
        savepointsRolledBack: 0,
        ...overrides,
    };

    return scenario;
}

const signal = () => new AbortController().signal;

test("selection and capture share the reporting currency and completed captures do not block a new currency", async () => {
    for (const currency of ["AUD", "NZD", "USD"]) {
        const state = setup({ currency });
        assert.equal((await captureDailySnapshots(signal())).captured, 1);
        const selection = state.queries[0];
        assert.match(selection.query, /s\.currency=\?/);
        assert.ok(selection.values.includes(currency));
        assert.match(selection.query, /j\.status='complete' or/);
        assert.equal(state.captures[0].options.currency, currency);
    }
});

test("automatic captures use a fresh timestamp for each owner on the reporting date", async () => {
    const now = Date.parse("2026-10-31T12:00:00.000Z");
    mock.timers.enable({ apis: ["Date"], now });
    const state = setup({
        owners: ["owner-a", "owner-b"],
        duringCapture: () => mock.timers.tick(1500),
    });
    assert.deepEqual(await captureDailySnapshots(signal()), {
        captured: 2,
        failed: 0,
        status: "complete",
    });
    for (const [index, capture] of state.captures.entries()) {
        assert.equal(capture.date, "2026-10-31");
        assert.equal(capture.options?.automatic, true);
        assert.equal(capture.options?.now.getTime(), now + index * 1500);
    }
});

test("selection crossing midnight leaves work pending without a dated capture or cooldown", async () => {
    mock.timers.enable({
        apis: ["Date"],
        now: Date.parse("2026-10-31T15:59:59.000Z"),
    });
    const state = setup({ afterSelection: () => mock.timers.tick(1500) });
    assert.deepEqual(await captureDailySnapshots(signal()), {
        captured: 0,
        failed: 0,
        status: "pending",
    });
    assert.deepEqual(state.captures, []);
    assert.deepEqual(state.jobs, []);
});

test("a batch crossing midnight does not use yesterday's date for the next owner", async () => {
    mock.timers.enable({
        apis: ["Date"],
        now: Date.parse("2026-10-31T15:59:59.000Z"),
    });
    const state = setup({
        owners: ["owner-a", "owner-b"],
        duringCapture: () => mock.timers.tick(1500),
    });
    assert.deepEqual(await captureDailySnapshots(signal()), {
        captured: 1,
        failed: 0,
        status: "pending",
    });
    assert.equal(state.captures.length, 1);
    assert.equal(state.captures[0].date, "2026-10-31");
    assert.equal(state.jobs.length, 1);
});

test("first-day selection requires details and ignores yesterday's retry cooldown", async () => {
    mock.timers.enable({
        apis: ["Date"],
        now: Date.parse("2026-10-31T16:00:00.000Z"),
    });
    const state = setup({ owners: [] });
    await captureDailySnapshots(signal());
    const selection = state.queries[0];
    assert.match(selection.query, /s\.details is not null/);
    assert.ok(selection.values.includes(true));
    assert.match(
        selection.query,
        /j\.snapshot_date\s*(?:<>|is distinct from)\s*\?/,
    );
    assert.ok(selection.values.includes("2026-11-01"));
});

test("daily selection keeps users with past history even when their last asset was archived", async () => {
    mock.timers.enable({
        apis: ["Date"],
        now: Date.parse("2026-11-01T16:00:00.000Z"),
    });
    const state = setup({ owners: [] });
    await captureDailySnapshots(signal());
    const selection = state.queries[0];
    assert.match(
        selection.query,
        /or exists\(select 1 from stash\.wealth_snapshot \w+ where \w+\."user"=u\.id\)/,
    );
    assert.ok(selection.values.includes(false));
    assert.match(selection.query, /for update of u skip locked/);
});

test("a busy owner is left retryable while other owners can complete", async () => {
    const state = setup({
        owners: ["owner-a", "owner-b"],
        busy: ["wealth:owner-a"],
    });
    assert.deepEqual(await captureDailySnapshots(signal()), {
        captured: 1,
        failed: 0,
        status: "pending",
    });
    assert.deepEqual(
        state.captures.map(({ user }) => user),
        ["owner-b"],
    );
    assert.equal(state.jobs.length, 1);
    assert.equal(state.jobs[0][0], "owner-b");
    const selections = state.queries.filter(({ query }) =>
        query.includes('select u.id from stash."user"'),
    );
    assert.match(selections[1].query, /u\.id\s*<>\s*all\(/);
    assert.ok(
        selections[1].values.some(
            (value) => Array.isArray(value) && value.includes("owner-a"),
        ),
    );
});

test("cancellation after selection rolls back without starting a capture", async () => {
    const controller = new AbortController();
    const state = setup({ afterSelection: () => controller.abort() });
    await assert.rejects(captureDailySnapshots(controller.signal), {
        name: "AbortError",
    });
    assert.deepEqual(state.captures, []);
    assert.deepEqual(state.jobs, []);
    assert.equal(state.rolledBack, 1);
});

test("cancellation during capture rolls back its savepoint without recording success or a retry cooldown", async () => {
    const controller = new AbortController();
    const state = setup({ duringCapture: () => controller.abort() });
    await assert.rejects(captureDailySnapshots(controller.signal), {
        name: "AbortError",
    });
    assert.equal(state.savepointsRolledBack, 1);
    assert.equal(state.savepointsCommitted, 0);
    assert.deepEqual(state.jobs, []);
    assert.equal(state.rolledBack, 1);
});

test("a failed capture records only its code and lets other owners proceed", async () => {
    mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-10-14") });
    const state = setup({
        owners: ["owner-a", "owner-b"],
        failures: {
            "owner-a": Object.assign(new Error("private portfolio content"), {
                code: "40001",
            }),
        },
    });
    assert.deepEqual(await captureDailySnapshots(signal()), {
        captured: 1,
        failed: 1,
        status: "complete",
    });
    assert.equal(state.savepointsRolledBack, 1);
    assert.deepEqual(state.jobs[0], [
        "owner-a",
        "2026-10-14",
        "failed",
        "40001",
    ]);
    assert.equal(
        JSON.stringify(state.jobs).includes("private portfolio"),
        false,
    );
});

test("stored failure codes are bounded and classify invalid portfolio data", async () => {
    const state = setup({
        owners: ["owner-a", "owner-b"],
        failures: {
            "owner-a": new DomainError("Private invalid portfolio", 422),
            "owner-b": { code: "Private provider response".repeat(1000) },
        },
    });
    assert.equal((await captureDailySnapshots(signal())).failed, 2);
    assert.equal(state.jobs[0].at(-1), "snapshot_invalid");
    assert.equal(state.jobs[1].at(-1), "snapshot_failed");
});

test("batch and time budgets leave unfinished work pending", async () => {
    mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-10-14") });
    const state = setup({
        owners: ["owner-a", "owner-b"],
        duringCapture: () => mock.timers.tick(35_000),
    });
    assert.equal((await captureDailySnapshots(signal())).status, "pending");
    assert.equal(state.captures.length, 1);
    setup();
    assert.equal((await captureDailySnapshots(signal(), 1)).status, "pending");
});

test("invalid limits and pre-aborted runs never open a transaction", async () => {
    const state = setup();
    for (const limit of [0, -1, 501, 1.5]) {
        await assert.rejects(captureDailySnapshots(signal(), limit), {
            message: "Invalid snapshot batch limit",
        });
    }
    const controller = new AbortController();
    controller.abort();
    await assert.rejects(captureDailySnapshots(controller.signal), {
        name: "AbortError",
    });
    assert.equal(state.transactions, 0);
});
