import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, mock, test } from "node:test";

import { RouteConflictError, RouteStore } from "portless";

afterEach(() => mock.restoreAll());

/** A private fixture route store never changes the user's running proxy. */
const fixture = async (context) => {
    const directory = await mkdtemp(join(tmpdir(), "stash-portless-test-"));
    context.after(() => rm(directory, { recursive: true, force: true }));
    const routes = [
        { hostname: "existing.localhost", port: 4321, pid: 987654 },
    ];
    await writeFile(join(directory, "routes.json"), JSON.stringify(routes));

    return { store: new RouteStore(directory), routes };
};

test("development routes retain processes that Windows does not permit signalling", async (context) => {
    const { store, routes } = await fixture(context);
    mock.method(process, "kill", (_pid, signal) => {
        assert.equal(signal, 0);
        throw Object.assign(new Error("Access denied"), { code: "EPERM" });
    });
    assert.deepEqual(store.loadRoutes(), routes);
    store.addRoute("stash.localhost", 4322, process.pid);
    assert.equal(store.loadRoutesRaw().length, 2);
    assert.throws(
        () => store.addRoute("existing.localhost", 4323, process.pid),
        RouteConflictError,
    );
});

test("development routes still discard processes that no longer exist", async (context) => {
    const { store } = await fixture(context);
    mock.method(process, "kill", (_pid, signal) => {
        assert.equal(signal, 0);
        throw Object.assign(new Error("No process"), { code: "ESRCH" });
    });
    assert.deepEqual(store.loadRoutes(), []);
});
