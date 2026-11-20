import { spawn } from "node:child_process";
import { readdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";

import { buildStartup } from "./build-startup.mjs";

await buildStartup();

const root = new URL("../", import.meta.url);
const files = (await readdir(new URL("tests/", root), { recursive: true }))
    .filter(
        (name) => /\.test\.(ts|mjs)$/.test(name) && name !== "runtime.test.mjs",
    )
    .map((name) => `tests/${name.replaceAll("\\", "/")}`);
const child = spawn(
    process.execPath,
    [
        "--import",
        "tsx",
        "--conditions=react-server",
        "--experimental-test-module-mocks",
        "--test",
        "--test-concurrency=2",
        ...files,
    ],
    {
        cwd: fileURLToPath(root),
        stdio: "inherit",
        windowsHide: true,
    },
);
child.once("error", () => {
    process.exitCode = 1;
});
child.once("exit", (code) => {
    process.exitCode = code ?? 1;
});
