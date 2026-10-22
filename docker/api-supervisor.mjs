import { spawn } from "node:child_process";
import { pathToFileURL } from "node:url";

/** Keep the API and scheduler in one restart unit and reap both on shutdown. */
export function supervise(commands, graceMs = 25_000) {
    const children = new Set();
    let stopping = false;
    let result = 0;
    let deadline;
    function stop(code, signal = "SIGTERM") {
        if (stopping) return;
        stopping = true;
        result = code;
        for (const child of children) child.kill(signal);
        deadline = setTimeout(() => {
            for (const child of children) child.kill("SIGKILL");
        }, graceMs);
        deadline.unref();
    }
    for (const command of commands) {
        const child = spawn(process.execPath, command, {
            stdio: "inherit",
            env: process.env,
        });
        children.add(child);
        child.once("error", () => {
            console.error("[supervisor] child process failed to start");
            stop(1);
        });
        child.once("close", (code) => {
            children.delete(child);
            if (!stopping) {
                console.error(
                    "[supervisor] child process exited; restarting the service is required",
                );
                stop(code || 1);
            }
            if (!children.size) {
                clearTimeout(deadline);
                process.exitCode = result;
            }
        });
    }
    process.once("SIGTERM", () => stop(0));
    process.once("SIGINT", () => stop(0, "SIGINT"));
}
if (
    process.argv[1] &&
    import.meta.url === pathToFileURL(process.argv[1]).href
) {
    supervise([["apps/api/server.js"], ["cron/scripts/cron-worker.mjs"]]);
}
