import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { stripVTControlCharacters } from "node:util";
import stringWidth from "string-width";
import { createBuildDisplay } from "./build-output.mjs";

const terminal = { columns: 80, rows: 24 };

test("parallel and cached BuildKit steps count once as Docker discovers more work", () => {
    const display = createBuildDisplay();
    const frame = () => stripVTControlCharacters(display.panel(terminal, 1000));
    assert.match(frame(), /Waiting for Docker/);
    for (const line of [
        "#0 building with desktop-linux",
        "#2 [build 1/3] COPY . .",
        "#3 [runtime 1/2] FROM node",
        "#3 0.2 DONE running tests",
        "#2 CACHED",
        "#2 DONE 0.1s",
    ])
        display.append(line);
    assert.match(frame(), /1\/2 observed steps done/);
    display.append("#3 DONE 0.3s");
    assert.match(frame(), /2 steps done/);
    display.append("#4 exporting to image");
    assert.match(frame(), /2\/3 observed steps done/);
});

test("the log window scrolls and clips wide text to fit a resized terminal", () => {
    const display = createBuildDisplay();
    for (let index = 0; index < 35; index++) display.append(`log ${index}`);
    display.append(`\x1b[31mlast\x1b[0m\t${"界👩‍💻".repeat(80)}`);
    const frame = stripVTControlCharacters(
        display.panel({ columns: 47, rows: 8 }, 0),
    );
    assert.match(frame, /log 33/);
    assert.doesNotMatch(frame, /log 32/);
    assert.match(frame, /last {4}界/);
    for (const row of frame.split("\n").slice(2))
        assert.equal(stringWidth(row), 46);
    assert.equal(display.tail().split("\n").length, 24);
    assert.equal(display.tail().includes("\x1b"), false);
    assert.equal(display.panel({ columns: 25, rows: 4 }, 0), "");
});

test("classic Docker steps report completed work before the current step", () => {
    const display = createBuildDisplay();
    display.append("Step 3/7 : RUN pnpm build");
    assert.match(display.panel(terminal, 0), /2\/7 steps done/);
});

test("a live build retains the full log on failure and removes it on success", (t) => {
    const directory = mkdtempSync(join(tmpdir(), "stash-release-log-test-"));
    t.after(() => rmSync(directory, { recursive: true, force: true }));
    const moduleUrl = new URL("./build-output.mjs", import.meta.url).href;
    const child = [
        'console.log("#1 0.1 [ERROR] could not resolve a workspace export");',
        'for (let line = 0; line < 50; line++) console.log("compiler context " + line);',
        'console.log("#1 [build] compiling");',
        'console.error("#2 CACHED");',
        'setTimeout(() => { process.stderr.write("compiler finished"); process.exitCode = Number(process.argv[1]); }, 600);',
    ].join("\n");
    // Give the subprocess a terminal surface even when the test runner is piping its own output.
    const runner = `
        process.stdout.isTTY = true;
        Object.assign(process.stderr, {isTTY: true, columns: 80, rows: 18});
        const {runBuild} = await import(${JSON.stringify(moduleUrl)});
        try {await runBuild(process.execPath, ["-e", ${JSON.stringify(child)}, process.argv[1]]);}
        catch(error){process.exitCode=error.exitCode;}
    `;
    const env = {
        ...process.env,
        TERM: "xterm",
        TMPDIR: directory,
        TMP: directory,
        TEMP: directory,
    };
    delete env.CI;
    const run = (code) =>
        spawnSync(
            process.execPath,
            ["--input-type=module", "-e", runner, String(code)],
            { encoding: "utf8", env, timeout: 10000 },
        );
    const result = run(9);
    assert.ifError(result.error);
    assert.equal(result.status, 9, result.stderr);
    const [frames, tail] = stripVTControlCharacters(result.stderr).split(
        "Last Docker output",
    );
    assert.match(frames, /Building docker image/);
    assert.match(frames, /Docker output/);
    assert.match(frames, /1\/2 observed steps done/);
    assert.match(tail, /#1 \[build\] compiling/);
    assert.match(tail, /compiler finished/);
    assert.doesNotMatch(tail, /could not resolve a workspace export/);
    const [filename] = readdirSync(directory);
    const logPath = join(directory, filename);
    assert.ok(tail.includes(logPath));
    const log = readFileSync(logPath, "utf8");
    assert.match(log, /could not resolve a workspace export/);
    assert.match(log, /compiler context 49/);
    assert.match(log, /#2 CACHED/);
    assert.match(log, /compiler finished/);

    const success = run(0);
    assert.equal(success.status, 0, success.stderr);
    assert.deepEqual(readdirSync(directory), [filename]);
});

test("redirected builds keep the full stdout and stderr and preserve the exit code", () => {
    const moduleUrl = new URL("./build-output.mjs", import.meta.url).href;
    const child =
        'for(let i=0;i<40;i++) console.log("line " + i); console.error("last error"); process.exitCode=7;';
    const runner = `import {runBuild} from ${JSON.stringify(moduleUrl)};
        try {await runBuild(process.execPath, ["-e", ${JSON.stringify(child)}]);}
        catch(error){console.error(error.message); process.exitCode=error.exitCode;}`;
    const result = spawnSync(
        process.execPath,
        ["--input-type=module", "-e", runner],
        { encoding: "utf8" },
    );
    assert.ifError(result.error);
    assert.equal(result.status, 7);
    assert.equal(result.stdout.trim().split(/\r?\n/).length, 40);
    assert.match(result.stderr, /Building docker image/);
    assert.match(result.stderr, /last error/);
    assert.match(result.stderr, /Docker build failed \(exit code 7\)/);
    assert.equal(result.stderr.includes("\x1b["), false);
});
