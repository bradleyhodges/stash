import { spawn } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const child = spawn(
    process.execPath,
    [
        require.resolve("mint"),
        "dev",
        "--no-open",
        "--port",
        process.env.PORT || "3000",
    ],
    { stdio: "inherit", env: process.env },
);

child.on("error", (error) => {
    console.error(`Could not start Mintlify: ${error.message}`);
    process.exitCode = 1;
});
child.on("exit", (code) => {
    process.exitCode = code ?? 1;
});

for (const signal of ["SIGINT", "SIGTERM"]) {
    process.on(signal, () => child.kill(signal));
}
