import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";

import { build } from "esbuild";

const { outputFiles } = await build({
    entryPoints: [
        fileURLToPath(
            new URL("../src/startup/startup-client.ts", import.meta.url),
        ),
    ],
    bundle: true,
    write: false,
    format: "iife",
    platform: "browser",
});
const script = outputFiles[0].text;
const settle = () => new Promise((resolve) => setImmediate(resolve));
const state = {
    ready: false,
    maintenance: false,
    percent: 55,
    elapsedSeconds: 10,
    estimateSeconds: 40,
    retrySeconds: null,
    tasks: [
        { id: "connectivity", status: "complete", detail: null },
        { id: "recovery", status: "complete", detail: null },
        {
            id: "migrations",
            status: "active",
            detail: "3 of 15 updates checked",
        },
        { id: "web", status: "pending", detail: null },
    ],
};

/** Run the shipped browser entry with controlled network, time and document boundaries. */
const browser = (fetchResponse = async () => Response.json(state)) => {
    const elements = new Map();
    for (const id of [
        "progress",
        "progress-indicator",
        "percent",
        "estimate",
        "elapsed",
        "connection",
        "announcement",
        ...state.tasks.map((task) => `task-${task.id}`),
    ]) {
        const detail = { textContent: "Checking status…" };
        elements.set(id, {
            value: 0,
            textContent: "",
            dataset: {},
            style: {},
            setAttribute() {},
            querySelector: () => detail,
        });
    }
    const timers = new Map();
    const events = new Map();
    let sequence = 0;
    let reloads = 0;
    let requests = 0;
    const document = {
        readyState: "complete",
        hidden: false,
        getElementById: (id) => elements.get(id),
        querySelector: (selector) => elements.get(selector.slice(1)),
        addEventListener: (name, handler) => events.set(name, handler),
    };
    const window = {
        setTimeout: (callback, delay) => {
            timers.set(++sequence, { callback, delay });
            return sequence;
        },
        clearTimeout: (id) => timers.delete(id),
        addEventListener: (name, handler) => events.set(name, handler),
        location: {
            reload: () => {
                reloads++;
            },
        },
    };
    runInNewContext(script, {
        document,
        window,
        AbortController,
        console,
        fetch: (url, options) => {
            requests++;
            assert.equal(url, "/_core/startup/status");
            assert.equal(options.cache, "no-store");
            return fetchResponse(options);
        },
    });
    return {
        elements,
        document,
        events,
        timers,
        get reloads() {
            return reloads;
        },
        get requests() {
            return requests;
        },
        async tick() {
            const [id, timer] = timers.entries().next().value;
            timers.delete(id);
            timer.callback();
            await settle();
        },
    };
};

test("renders the real API pending state, native progress and completed work", async () => {
    const app = browser();
    await settle();
    assert.equal(app.elements.get("progress").value, 55);
    assert.equal(app.elements.get("percent").textContent, "55%");
    assert.equal(app.elements.get("task-web").dataset.status, "pending");
    assert.equal(
        app.elements.get("task-web").querySelector().textContent,
        "Waiting",
    );
    assert.equal(
        app.elements.get("task-migrations").querySelector().textContent,
        "3 of 15 updates checked",
    );
    assert.equal(
        app.elements.get("task-connectivity").querySelector().textContent,
        "Done",
    );
    assert.equal(
        app.elements.get("estimate").textContent,
        "About 40s remaining",
    );
});

test("malformed and failed responses back off without reloading or replacing progress", async () => {
    let calls = 0;
    const app = browser(async () =>
        ++calls === 1 ? Response.json(state) : Response.json({ ready: true }),
    );
    await settle();
    await app.tick();
    assert.equal(app.reloads, 0);
    assert.equal(app.elements.get("progress").value, 55);
    assert.match(app.elements.get("connection").textContent, /Reconnecting/);
    assert.equal([...app.timers.values()][0].delay, 2000);
    for (let index = 0; index < 8; index++) await app.tick();
    assert.equal([...app.timers.values()][0].delay, 30000);
});

test("reloads the current URL once when ready and clears timers", async () => {
    const app = browser(async () =>
        Response.json({ ready: true, maintenance: false }),
    );
    await settle();
    assert.equal(app.reloads, 1);
    assert.equal(app.timers.size, 0);
    app.events.get("visibilitychange")();
    await settle();
    assert.equal(app.requests, 1);
});

test("maintenance prevents reload; server text stays text and percentages are bounded", async () => {
    const app = browser(async () =>
        Response.json({
            ...state,
            ready: true,
            maintenance: true,
            percent: 150,
            tasks: [
                {
                    id: "migrations",
                    status: "active",
                    detail: "<img src=x onerror=alert(1)>",
                },
            ],
        }),
    );
    await settle();
    assert.equal(app.reloads, 0);
    assert.equal(app.elements.get("progress").value, 100);
    assert.equal(
        app.elements.get("estimate").textContent,
        "Maintenance in progress",
    );
    assert.equal(
        app.elements.get("task-migrations").querySelector().textContent,
        "<img src=x onerror=alert(1)>",
    );
});

test("hidden tabs poll slowly and visibility resumes promptly without overlapping requests", async () => {
    const app = browser();
    app.document.hidden = true;
    await settle();
    assert.equal([...app.timers.values()][0].delay, 10000);
    app.document.hidden = false;
    app.events.get("visibilitychange")();
    app.events.get("visibilitychange")();
    await settle();
    assert.equal(app.requests, 2);
    assert.equal(app.timers.size, 1);
});

test("pagehide aborts work and a back-forward cache restore resumes polling", async () => {
    const app = browser();
    await settle();
    app.events.get("pagehide")();
    assert.equal(app.timers.size, 0);
    app.events.get("pageshow")({ persisted: true });
    await settle();
    assert.equal(app.requests, 2);
    assert.equal(app.timers.size, 1);
});

test("a stalled request times out and schedules a retry", async () => {
    const app = browser(
        ({ signal }) =>
            new Promise((_resolve, reject) => {
                signal.addEventListener(
                    "abort",
                    () => reject(new Error("aborted")),
                    { once: true },
                );
            }),
    );
    await app.tick();
    assert.equal(app.reloads, 0);
    assert.match(app.elements.get("connection").textContent, /Reconnecting/);
    assert.equal([...app.timers.values()][0].delay, 2000);
});
