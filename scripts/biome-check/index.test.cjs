const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { test } = require("node:test");

function fixture(t) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "stash-biome-test-"));
    t.after(() => {
        assert.equal(path.dirname(root), path.resolve(os.tmpdir()));
        assert.ok(path.basename(root).startsWith("stash-biome-test-"));
        fs.rmSync(root, { recursive: true, force: true });
    });
    fs.mkdirSync(path.join(root, "scripts/biome-check"), { recursive: true });
    for (const name of fs.readdirSync(__dirname)) {
        if (name.endsWith(".cjs") && !name.endsWith(".test.cjs")) {
            fs.copyFileSync(
                path.join(__dirname, name),
                path.join(root, "scripts/biome-check", name),
            );
        }
    }
    fs.mkdirSync(path.join(root, "node_modules/@biomejs"), { recursive: true });
    fs.symlinkSync(
        path.dirname(require.resolve("@biomejs/biome/package.json")),
        path.join(root, "node_modules/@biomejs/biome"),
        "junction",
    );
    fs.writeFileSync(path.join(root, "package.json"), "{}");
    fs.writeFileSync(
        path.join(root, "biome.json"),
        JSON.stringify({
            root: true,
            formatter: { enabled: false },
            assist: { enabled: false },
            linter: {
                rules: {
                    preset: "none",
                    suspicious: { noDoubleEquals: "error" },
                },
            },
            files: { includes: ["**", "!!docs/biome", "!!node_modules"] },
        }),
    );
    return {
        root,
        write(name, content) {
            fs.writeFileSync(path.join(root, name), content);
        },
        run(...args) {
            return spawnSync(
                process.execPath,
                [path.join(root, "scripts/biome-check/index.cjs"), ...args],
                {
                    cwd: root,
                    encoding: "utf8",
                    windowsHide: true,
                    timeout: 30_000,
                },
            );
        },
        report() {
            return JSON.parse(
                fs.readFileSync(
                    path.join(root, "docs/biome/latest.json"),
                    "utf8",
                ),
            );
        },
    };
}

test("a real Biome error becomes a usable report instead of crashing", (t) => {
    const f = fixture(t);
    f.write(
        "example & file.js",
        "export const same = (value) => value == 1;\n",
    );
    const run = f.run("example & file.js");
    assert.equal(run.status, 0, run.stderr);
    const report = f.report();
    assert.equal(report.total, 1);
    assert.equal(report.findings[0].rule, "lint/suspicious/noDoubleEquals");
    assert.equal(report.findings[0].file, "example & file.js");
    assert.equal(report.findings[0].line, 1);
    assert.equal(report.findings[0].severity, "error");
    assert.equal(f.run("--check", "example & file.js").status, 1);
    assert.equal(f.report().total, 1);
});

test("captures more than 200 findings and queries bounded pages without running Biome", (t) => {
    const f = fixture(t);
    f.write(
        "many.js",
        Array.from(
            { length: 205 },
            (_, i) => `export const item${i} = (value) => value == 1;`,
        ).join("\n"),
    );
    assert.equal(f.run("many.js").status, 0);
    assert.equal(f.report().total, 205);
    f.write("biome.json", "invalid config");
    const run = f.run(
        "list",
        "--rule",
        "noDoubleEquals",
        "--file",
        "many.js",
        "--severity",
        "error",
        "--limit",
        "2",
        "--offset",
        "203",
    );
    assert.equal(run.status, 0, run.stderr);
    const page = JSON.parse(run.stdout);
    assert.equal(page.total, 205);
    assert.equal(page.findings.length, 2);
    assert.equal(page.findings[0].line, 204);
    assert.equal(page.nextOffset, null);
    assert.equal(JSON.parse(f.run("list").stdout).findings.length, 20);
    assert.equal(JSON.parse(f.run("summary").stdout).rules[0].count, 205);
    assert.equal(f.run("--", "list", "--limit", "1").status, 0);
});

test("reruns replace stale findings, retain stable IDs, and record the selected scope", (t) => {
    const f = fixture(t);
    f.write("a.js", "export const a = (value) => value == 1;\n");
    f.write("b.js", "export const b = (value) => value == 2;\n");
    assert.equal(f.run("a.js", "b.js").status, 0);
    const first = f.report().findings;
    assert.equal(f.run("b.js", "a.js").status, 0);
    assert.deepEqual(f.report().findings, first);
    f.write("a.js", "export const a = (value) => value === 1;\n");
    assert.equal(f.run("--check", "a.js").status, 0);
    assert.equal(f.report().total, 0);
    assert.deepEqual(f.report().scopes, ["a.js"]);
    assert.equal(JSON.parse(f.run("list").stdout).findings.length, 0);
});

test("syntax errors remain visible and invalid configuration cannot overwrite a valid snapshot", (t) => {
    const f = fixture(t);
    f.write("broken.js", "export const = ;\n");
    assert.equal(f.run("broken.js").status, 0);
    const previous = f.report();
    assert.ok(
        previous.findings.some(
            (finding) =>
                finding.rule.startsWith("parse") &&
                finding.severity === "error",
        ),
    );
    f.write("biome.json", "invalid config");
    const run = f.run("broken.js");
    assert.equal(run.status, 2);
    assert.match(run.stderr, /Biome|report/i);
    assert.deepEqual(f.report(), previous);
});

test("rejects unsafe or mistyped CLI options and gives a useful missing-report error", (t) => {
    const f = fixture(t);
    assert.equal(f.run("list").status, 2);
    for (const args of [
        ["--write"],
        ["list", "--limit", "0"],
        ["list", "--offset", "-1"],
        ["list", "--severity", "typo"],
    ]) {
        assert.equal(f.run(...args).status, 2, args.join(" "));
    }
    assert.equal(f.run("--help").status, 0);
    assert.equal(f.run("missing.js").status, 2);
});

test("warnings remain queryable without making --check fail", (t) => {
    const f = fixture(t);
    const config = JSON.parse(
        fs.readFileSync(path.join(f.root, "biome.json"), "utf8"),
    );
    config.linter.rules.suspicious.noDoubleEquals = "warn";
    f.write("biome.json", JSON.stringify(config));
    f.write("warning.js", "export const same = (value) => value == 1;\n");
    assert.equal(f.run("--check", "warning.js").status, 0);
    assert.equal(f.report().bySeverity.warning, 1);
});
