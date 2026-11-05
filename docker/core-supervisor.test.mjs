import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { EventEmitter } from "node:events";
import { isAbsolute } from "node:path";
import { test } from "node:test";
import { runtimeCommands, superviseCore } from "./core-supervisor.mjs";

function harness(graceMs = 500, overrides = {}) {
    const signals = new EventEmitter();
    const children = [];
    const events = [];
    const running = superviseCore(
        runtimeCommands({ AUTH_SECRET: "test-only" }),
        {
            signals,
            graceMs,
            log: () => {},
            platform: "linux",
            waitWeb: async () => {},
            groupRunning: async () => false,
            ...overrides,
            spawnChild(_executable, args, options) {
                const child = new EventEmitter();
                child.kill = (signal) => {
                    events.push([children.indexOf(child), signal]);
                    return true;
                };
                children.push(child);
                child.connected = true;
                child.messages = [];
                child.send = (message, callback) => {
                    child.messages.push(message);
                    callback?.(null);
                };
                child.command = { args, options };
                return child;
            },
        },
    );
    return { signals, children, events, running };
}

test("private IPC pauses web without failing the unit and resumes a new listening child", async () => {
    const h = harness();
    const core = h.children[0];
    core.emit("message", {
        type: "stash:maintenance",
        version: 1,
        id: "pause",
        token: "snapshot",
        action: "pause",
    });
    await new Promise((resolve) => setTimeout(resolve, 5));
    assert.deepEqual(h.events, [[1, "SIGTERM"]]);
    h.children[1].emit("close", 0, null);
    await new Promise((resolve) => setTimeout(resolve, 5));
    assert.equal(core.messages.at(-1)?.state, "paused");
    core.emit("message", {
        type: "stash:maintenance",
        version: 1,
        id: "resume",
        token: "snapshot",
        action: "resume",
    });
    await new Promise((resolve) => setTimeout(resolve, 5));
    assert.equal(h.children.length, 3);
    assert.equal(core.messages.at(-1)?.state, "running");
    h.signals.emit("SIGTERM");
    core.emit("close", 0, null);
    h.children[2].emit("close", 0, null);
    assert.equal(await h.running, 0);
});

test("runtime separates the core and Next ports and React conditions", () => {
    const [core, web] = runtimeCommands({
        PORT: "7400",
        HOST: "0.0.0.0",
        AUTH_SECRET: "test-only",
        MIGRATION_DATABASE_URL:
            "postgres://owner:owner-test-secret@database/stash",
        STASH_INTEGRATION_ENCRYPTION_KEY: "legacy-test-secret",
    });
    assert.deepEqual(core.args, [
        "--conditions=react-server",
        "apps/server/dist/index.js",
    ]);
    assert.deepEqual(web.args, ["apps/web/server.js"]);
    assert.equal(core.env.PORT, "7400");
    assert.equal(core.env.NEXT_ORIGIN, "http://127.0.0.1:6351");
    assert.equal(web.env.PORT, "6351");
    assert.equal(web.env.HOSTNAME, "127.0.0.1");
    assert.equal(core.env.AUTH_SECRET, web.env.AUTH_SECRET);
    assert.ok(isAbsolute(core.env.STASH_LOG_DIR));
    assert.equal(core.env.STASH_LOG_DIR, web.env.STASH_LOG_DIR);
    assert.equal(web.env.MIGRATION_DATABASE_URL, undefined);
    assert.equal(web.env.STASH_INTEGRATION_ENCRYPTION_KEY, undefined);
    assert.equal(
        core.env.MIGRATION_DATABASE_URL,
        "postgres://owner:owner-test-secret@database/stash",
    );
    assert.equal(
        core.env.STASH_INTEGRATION_ENCRYPTION_KEY,
        "legacy-test-secret",
    );
});

test("Windows snapshots wait for successful tree termination before acknowledging pause", async () => {
    let finishTree;
    const h = harness(500, {
        platform: "win32",
        killWindowsTree: (_pid, callback) => {
            finishTree = callback;
        },
    });
    const [core, web] = h.children;
    web.pid = 102;
    core.emit("message", {
        type: "stash:maintenance",
        version: 1,
        id: "pause",
        token: "snapshot",
        action: "pause",
    });
    await new Promise((resolve) => setTimeout(resolve, 5));
    web.emit("close", 1, null);
    await new Promise((resolve) => setTimeout(resolve, 5));
    assert.equal(core.messages.length, 0);
    assert.equal(typeof finishTree, "function");
    finishTree(null);
    await new Promise((resolve) => setTimeout(resolve, 5));
    assert.equal(core.messages.at(-1)?.state, "paused");
    core.emit("message", {
        type: "stash:maintenance",
        version: 1,
        id: "resume",
        token: "snapshot",
        action: "resume",
    });
    await new Promise((resolve) => setTimeout(resolve, 5));
    assert.equal(core.messages.at(-1)?.state, "running");
    assert.equal(h.children.length, 3);
    h.signals.emit("SIGTERM");
    core.emit("close", 0, null);
    h.children[2].emit("close", 0, null);
    assert.equal(await h.running, 0);
});

test("Windows snapshots fail closed when tree termination fails after parent exit", async () => {
    let finishTree;
    const h = harness(500, {
        platform: "win32",
        killWindowsTree: (_pid, callback) => {
            finishTree = callback;
        },
    });
    const [core, web] = h.children;
    web.pid = 102;
    core.emit("message", {
        type: "stash:maintenance",
        version: 1,
        id: "pause",
        token: "snapshot",
        action: "pause",
    });
    await new Promise((resolve) => setTimeout(resolve, 5));
    web.emit("close", 1, null);
    assert.equal(typeof finishTree, "function");
    finishTree(new Error("tree still running"));
    await new Promise((resolve) => setTimeout(resolve, 5));
    assert.equal(core.messages.at(-1)?.ok, false);
    core.emit("close", 0, null);
    assert.equal(await h.running, 1);
});

test("Windows shutdown terminates each owned child tree so Next workers cannot retain their port", async () => {
    const terminated = [];
    const h = harness(500, {
        platform: "win32",
        killWindowsTree: (pid, callback) => {
            terminated.push(pid);
            callback(null);
        },
    });
    h.children[0].pid = 101;
    h.children[1].pid = 102;
    h.signals.emit("SIGTERM");
    assert.deepEqual(terminated, [101]);
    h.children[0].emit("close", 0, null);
    assert.deepEqual(terminated, [101, 102]);
    h.children[1].emit("close", 0, null);
    assert.equal(await h.running, 0);
});

test("graceful shutdown drains core before stopping its Next upstream", async () => {
    const h = harness();
    h.signals.emit("SIGTERM");
    h.signals.emit("SIGTERM");
    assert.equal(h.signals.listenerCount("SIGTERM"), 1);
    assert.deepEqual(h.events, [[0, "SIGTERM"]]);
    h.children[0].emit("close", 0, null);
    assert.deepEqual(h.events, [
        [0, "SIGTERM"],
        [1, "SIGTERM"],
    ]);
    h.children[1].emit("close", 0, null);
    assert.equal(await h.running, 0);
    assert.equal(h.signals.listenerCount("SIGTERM"), 0);
    assert.equal(h.signals.listenerCount("SIGINT"), 0);
});

test("unexpected clean web exit still fails the restart unit", async () => {
    const h = harness();
    h.children[1].emit("close", 0, null);
    assert.deepEqual(h.events, [[0, "SIGTERM"]]);
    h.children[0].emit("close", 0, null);
    assert.equal(await h.running, 1);
});

test("an upstream exit during core drain is still unexpected", async () => {
    const h = harness();
    h.signals.emit("SIGTERM");
    h.children[1].emit("close", 0, null);
    h.children[0].emit("close", 0, null);
    assert.equal(await h.running, 1);
});

test("core failure stops web and retains its nonzero exit code", async () => {
    const h = harness();
    h.children[0].emit("close", 7, null);
    assert.deepEqual(h.events, [[1, "SIGTERM"]]);
    h.children[1].emit("close", null, "SIGTERM");
    assert.equal(await h.running, 7);
});

test("spawn errors stop both processes without leaking error contents", async () => {
    const h = harness();
    h.children[0].emit("error", new Error("postgres://secret.invalid"));
    assert.deepEqual(h.events, [
        [0, "SIGTERM"],
        [1, "SIGTERM"],
    ]);
    h.children[0].emit("close", -2, null);
    h.children[1].emit("close", null, "SIGTERM");
    assert.equal(await h.running, 1);
});

test("shutdown deadline kills remaining children and reports failure", async () => {
    const h = harness(10);
    h.signals.emit("SIGINT");
    await new Promise((resolve) => setTimeout(resolve, 30));
    assert.deepEqual(h.events, [
        [0, "SIGINT"],
        [0, "SIGKILL"],
        [1, "SIGKILL"],
    ]);
    h.children[0].emit("close", null, "SIGKILL");
    h.children[1].emit("close", null, "SIGKILL");
    assert.equal(await h.running, 1);
});

test("invalid process configuration fails before launching children", () => {
    assert.throws(() => runtimeCommands({ PORT: "6351" }), /different/);
    assert.throws(
        () => runtimeCommands({ STASH_NEXT_PORT: "not-a-port" }),
        /STASH_NEXT_PORT/,
    );
    assert.throws(
        () => runtimeCommands({ NODE_OPTIONS: "--conditions=react-server" }),
        /NODE_OPTIONS/,
    );
});

test("a real crashed child terminates its sibling and the supervisor", {
    timeout: 5000,
}, async (t) => {
    const module = new URL("./core-supervisor.mjs", import.meta.url).href;
    const script = `import { superviseCore } from ${JSON.stringify(module)};
        setTimeout(() => process.exit(98), 3000).unref();
        process.exitCode = await superviseCore([
            { name: 'core', args: ['-e', 'process.exit(7)'], env: process.env },
            { name: 'web', args: ['-e', "setTimeout(() => { console.log('fixture-expired'); process.exit(99); }, 2000)"], env: process.env }
        ], { graceMs: 100 });`;
    const child = spawn(
        process.execPath,
        ["--input-type=module", "-e", script],
        { stdio: ["ignore", "pipe", "ignore"], windowsHide: true },
    );
    t.after(() => child.kill("SIGKILL"));
    let output = "";
    child.stdout.on("data", (data) => {
        output += data.toString();
    });
    const code = await new Promise((resolve, reject) => {
        child.once("error", reject);
        child.once("close", resolve);
    });
    assert.equal(code, 7);
    assert.doesNotMatch(output, /fixture-expired/);
});

test("POSIX children keep the upstream alive until core finishes draining", {
    timeout: 5000,
    skip: process.platform === "win32",
}, async (t) => {
    const module = new URL("./core-supervisor.mjs", import.meta.url).href;
    const core =
        "setTimeout(() => process.exit(99), 2000); process.on('SIGTERM', () => setTimeout(() => { console.log('core-drained'); process.exit(0); }, 30)); console.log('core-ready')";
    const web =
        "setTimeout(() => process.exit(99), 2000); process.on('SIGTERM', () => { console.log('web-stopped'); process.exit(0); }); console.log('web-ready')";
    const script = `import { spawn } from 'node:child_process';
        import { superviseCore } from ${JSON.stringify(module)};
        setTimeout(() => process.exit(98), 3000).unref();
        let ready = 0;
        process.exitCode = await superviseCore([
            { name: 'core', args: ['-e', ${JSON.stringify(core)}], env: process.env },
            { name: 'web', args: ['-e', ${JSON.stringify(web)}], env: process.env }
        ], { graceMs: 1000, spawnChild(executable, args, options) {
            const child = spawn(executable, args, { ...options, stdio: ['ignore', 'pipe', 'inherit'] });
            child.stdout.on('data', data => {
                process.stdout.write(data);
                if (data.toString().includes('-ready') && ++ready === 2) process.emit('SIGTERM');
            });
            return child;
        } });`;
    const child = spawn(
        process.execPath,
        ["--input-type=module", "-e", script],
        { stdio: ["ignore", "pipe", "pipe"] },
    );
    t.after(() => child.kill("SIGKILL"));
    let output = "";
    child.stdout.on("data", (data) => {
        output += data.toString();
    });
    const code = await new Promise((resolve, reject) => {
        child.once("error", reject);
        child.once("close", resolve);
    });
    assert.equal(code, 0);
    assert.match(output, /core-drained[\s\S]*web-stopped/);
});
