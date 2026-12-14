import { execFile, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { connect } from "node:net";
import { resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import { releaseEnvironment } from "./diagnostics.mjs";

function port(value, name, fallback) {
    if (value === undefined) return String(fallback);
    if (!/^\d+$/.test(value) || Number(value) < 1 || Number(value) > 65535)
        throw new Error(`${name} must be a port from 1 to 65535`);
    return String(Number(value));
}

/** Build a private process unit and identify only this unit's Next database sessions. */
export function runtimeCommands(env = process.env) {
    if ((env.NODE_OPTIONS ?? "").includes("react-server"))
        throw new Error(
            "Do not set react-server in NODE_OPTIONS; only core uses that condition",
        );
    const publicPort = port(env.PORT, "PORT", 6350),
        nextPort = port(env.STASH_NEXT_PORT, "STASH_NEXT_PORT", 6351);
    if (publicPort === nextPort)
        throw new Error("Core and Next must use different ports");
    const identity = randomUUID(),
        webTag = `stash-web-${identity}`;
    const common = {
        ...env,
        NODE_ENV: env.NODE_ENV ?? "production",
        STASH_LOG_DIR: resolve(
            env.STASH_LOG_DIR ||
                (process.platform === "win32" ? ".cache/logs" : "/logs"),
        ),
    };
    const webEnvironment = {
        ...common,
        PORT: nextPort,
        HOSTNAME: "127.0.0.1",
        HOST: "127.0.0.1",
        STASH_DATABASE_APPLICATION_NAME: webTag,
    };
    delete webEnvironment.MIGRATION_DATABASE_URL;
    delete webEnvironment.STASH_SENTRY_CORE_DSN;
    delete webEnvironment.STASH_INTEGRATION_ENCRYPTION_KEY;
    delete webEnvironment.STASH_SUPERVISED;
    delete webEnvironment.STASH_WEB_DATABASE_APPLICATION_NAME;
    return [
        {
            name: "core",
            args: ["--conditions=react-server", "apps/server/dist/index.js"],
            env: {
                ...common,
                PORT: publicPort,
                HOST: env.HOST ?? "0.0.0.0",
                NEXT_ORIGIN: `http://127.0.0.1:${nextPort}`,
                STASH_SUPERVISED: "1",
                STASH_WEB_DATABASE_APPLICATION_NAME: webTag,
                STASH_DATABASE_APPLICATION_NAME: `stash-core-${identity}`,
            },
        },
        {
            name: "web",
            args: ["apps/web/server.js"],
            env: webEnvironment,
            readyPort: Number(nextPort),
        },
    ];
}

/** Zombie processes cannot write; all live members of the Linux process group must exit. */
async function linuxGroupRunning(group) {
    for (const entry of await readdir("/proc")) {
        if (!/^\d+$/.test(entry)) continue;
        try {
            const value = await readFile(`/proc/${entry}/stat`, "utf8");
            const fields = value.slice(value.lastIndexOf(")") + 2).split(" ");
            if (Number(fields[2]) === group && !["Z", "X"].includes(fields[0]))
                return true;
        } catch (error) {
            if (error?.code !== "ENOENT" && error?.code !== "ESRCH")
                throw error;
        }
    }
    return false;
}
async function waitForWeb(command, signal) {
    if (!Number.isSafeInteger(command.readyPort))
        throw new Error("Web readiness port is missing");
    while (!signal.aborted) {
        const ready = await new Promise((resolve) => {
            const socket = connect({
                host: "127.0.0.1",
                port: command.readyPort,
            });
            const finish = (value) => {
                signal.removeEventListener("abort", abort);
                socket.destroy();
                resolve(value);
            };
            const abort = () => finish(false);
            socket.once("connect", () => finish(true));
            socket.once("error", () => finish(false));
            socket.setTimeout(250, () => finish(false));
            signal.addEventListener("abort", abort, { once: true });
        });
        if (ready) return;
        await delay(50, undefined, { signal });
    }
    signal.throwIfAborted();
}

/** Core drains first. Only its private IPC channel may stop/restart the supervised web process. */
export function superviseCore(
    commands,
    {
        graceMs = 25_000,
        pauseMs = 15_000,
        webReadyMs = 15_000,
        snapshotLeaseMs = 20 * 60_000,
        signals = process,
        spawnChild = spawn,
        killWindowsTree = (pid, callback) =>
            execFile(
                "taskkill.exe",
                ["/PID", String(pid), "/T", "/F"],
                { windowsHide: true, timeout: pauseMs },
                callback,
            ),
        platform = process.platform,
        groupRunning = linuxGroupRunning,
        waitWeb = waitForWeb,
        log = (event) => console.error(JSON.stringify(event)),
    } = {},
) {
    if (
        !commands.length ||
        [graceMs, pauseMs, webReadyMs, snapshotLeaseMs].some(
            (value) => !Number.isSafeInteger(value) || value < 1,
        )
    )
        throw new Error("Services and positive deadlines are required");
    return new Promise((resolve) => {
        const children = new Set(),
            expected = new Map(),
            exited = new Map();
        const abort = new AbortController(),
            webCommand = commands.find((command) => command.name === "web");
        let primary,
            web,
            stopping = false,
            draining = false,
            result = 0,
            deadline,
            lease;
        let shutdownSignal = "SIGTERM",
            maintenanceToken,
            queue = Promise.resolve(),
            queued = 0;
        function terminateChild(child, signal, reason = "shutdown") {
            expected.set(child, reason);
            try {
                if (platform === "win32" && child.pid) {
                    // Next dev forks a worker; killing only its parent leaves the port occupied.
                    killWindowsTree(child.pid, (error) => {
                        if (!error || !children.has(child)) return;
                        result ||= 1;
                        log({ level: "error", event: "service_signal_failed" });
                    });
                } else if (child === web && child.pid && platform !== "win32")
                    process.kill(-child.pid, signal);
                else child.kill(signal);
            } catch (error) {
                if (error?.code !== "ESRCH") {
                    result ||= 1;
                    log({ level: "error", event: "service_signal_failed" });
                }
            }
        }
        function finish() {
            if (children.size) return;
            clearTimeout(deadline);
            clearTimeout(lease);
            signals.off("SIGTERM", terminate);
            signals.off("SIGINT", interrupt);
            resolve(result);
        }
        function stop(code, signal = "SIGTERM", drain = false) {
            if (stopping) return;
            stopping = true;
            draining = drain;
            result ||= code;
            shutdownSignal = signal;
            abort.abort();
            clearTimeout(lease);
            deadline = setTimeout(() => {
                if (!children.size) return;
                result ||= 1;
                draining = false;
                log({ level: "error", event: "shutdown_deadline_exceeded" });
                for (const child of children) terminateChild(child, "SIGKILL");
            }, graceMs);
            deadline.unref();
            if (drain && primary && children.has(primary))
                terminateChild(primary, signal);
            else for (const child of children) terminateChild(child, signal);
            finish();
        }
        const terminate = () => stop(0, "SIGTERM", true),
            interrupt = () => stop(0, "SIGINT", true);
        signals.on("SIGTERM", terminate);
        signals.on("SIGINT", interrupt);
        function reply(message, ok, state) {
            if (!primary?.connected) return;
            try {
                primary.send(
                    {
                        type: "stash:maintenance-result",
                        version: 1,
                        id: message.id,
                        ok,
                        state,
                    },
                    () => {},
                );
            } catch {
                /* The unit will stop when the core disconnects. */
            }
        }
        async function bounded(work, milliseconds) {
            let timer;
            try {
                return await Promise.race([
                    work,
                    new Promise((_resolve, reject) => {
                        timer = setTimeout(
                            () => reject(new Error("Deadline exceeded")),
                            milliseconds,
                        );
                    }),
                ]);
            } finally {
                clearTimeout(timer);
            }
        }
        async function handle(message) {
            if (
                stopping ||
                !["linux", "win32"].includes(platform) ||
                !webCommand
            ) {
                reply(message, false, "unavailable");
                return;
            }
            if (message.action === "pause") {
                if (maintenanceToken) {
                    reply(
                        message,
                        maintenanceToken === message.token && !web,
                        web ? "unavailable" : "paused",
                    );
                    return;
                }
                if (!web || !children.has(web)) {
                    reply(message, false, "unavailable");
                    return;
                }
                maintenanceToken = message.token;
                const child = web;
                const exit = exited.get(child);
                try {
                    if (platform === "win32") {
                        // Parent exit alone does not prove Next's worker tree has stopped.
                        if (!child.pid)
                            throw new Error("Web process ID unavailable");
                        expected.set(child, "pause");
                        const terminated = new Promise(
                            (resolveTree, rejectTree) => {
                                killWindowsTree(child.pid, (error) =>
                                    error ? rejectTree(error) : resolveTree(),
                                );
                            },
                        );
                        await bounded(Promise.all([exit, terminated]), pauseMs);
                    } else {
                        terminateChild(child, "SIGTERM", "pause");
                        try {
                            await bounded(exit, pauseMs);
                        } catch {
                            terminateChild(child, "SIGKILL", "pause");
                            await bounded(exit, 5000);
                        }
                    }
                    if (child.pid && platform === "linux") {
                        try {
                            process.kill(-child.pid, "SIGKILL");
                        } catch (error) {
                            if (error?.code !== "ESRCH") throw error;
                        }
                        const groupDeadline = Date.now() + 5000;
                        while (await groupRunning(child.pid)) {
                            if (Date.now() >= groupDeadline)
                                throw new Error(
                                    "Web process group did not stop",
                                );
                            await delay(10);
                        }
                    }
                    if (stopping) {
                        reply(message, false, "stopping");
                        return;
                    }
                    web = undefined;
                    lease = setTimeout(() => {
                        log({
                            level: "error",
                            event: "snapshot_lease_expired",
                        });
                        stop(1);
                    }, snapshotLeaseMs);
                    lease.unref();
                    reply(message, true, "paused");
                } catch {
                    reply(message, false, "unavailable");
                    stop(1);
                }
            } else {
                if (maintenanceToken && maintenanceToken !== message.token) {
                    reply(message, false, "unavailable");
                    return;
                }
                if (!maintenanceToken) {
                    reply(message, true, "running");
                    return;
                }
                clearTimeout(lease);
                try {
                    if (!web) web = launch(webCommand);
                    const readyAbort = new AbortController(),
                        timer = setTimeout(
                            () => readyAbort.abort(),
                            webReadyMs,
                        );
                    try {
                        await waitWeb(
                            webCommand,
                            AbortSignal.any([readyAbort.signal, abort.signal]),
                        );
                    } finally {
                        clearTimeout(timer);
                    }
                    if (stopping || !children.has(web))
                        throw new Error("Web exited during restart");
                    maintenanceToken = undefined;
                    reply(message, true, "running");
                } catch {
                    reply(message, false, "unavailable");
                    stop(1);
                }
            }
        }
        function message(value) {
            if (!value || typeof value !== "object" || Array.isArray(value))
                return;
            if (
                Object.keys(value).sort().join(",") !==
                    "action,id,token,type,version" ||
                value.type !== "stash:maintenance" ||
                value.version !== 1 ||
                !["pause", "resume"].includes(value.action) ||
                typeof value.id !== "string" ||
                !/^[a-zA-Z0-9-]{1,64}$/.test(value.id) ||
                typeof value.token !== "string" ||
                !/^[a-zA-Z0-9-]{1,64}$/.test(value.token)
            )
                return;
            if (queued >= 8) {
                reply(value, false, "unavailable");
                return;
            }
            queued++;
            queue = queue
                .then(() => handle(value))
                .catch(() => {
                    reply(value, false, "unavailable");
                    stop(1);
                })
                .finally(() => {
                    queued--;
                });
        }
        function launch(command) {
            let child;
            try {
                child = spawnChild(process.execPath, command.args, {
                    stdio:
                        command.name === "core"
                            ? ["inherit", "inherit", "inherit", "ipc"]
                            : "inherit",
                    detached: command.name === "web" && platform !== "win32",
                    env: command.env,
                    cwd: command.cwd,
                    windowsHide: true,
                });
            } catch {
                log({
                    level: "error",
                    event: "service_spawn_failed",
                    service: command.name,
                });
                stop(1);
                return undefined;
            }
            children.add(child);
            if (command.name === "web") web = child;
            if (!primary) {
                primary = child;
                child.on("message", message);
                child.on("disconnect", () => {
                    if (!stopping) stop(1);
                });
            }
            let close;
            exited.set(
                child,
                new Promise((resolveExit) => {
                    close = resolveExit;
                }),
            );
            child.once("error", () => {
                log({
                    level: "error",
                    event: "service_spawn_failed",
                    service: command.name,
                });
                result ||= 1;
                stop(1);
            });
            child.once("exit", (code) => {
                // Descendants can keep inherited stdio open after their parent exits.
                // Detect failure at exit, then terminate the group before waiting for close.
                if (!expected.has(child) && !stopping) {
                    log({
                        level: "error",
                        event: "service_exited",
                        service: command.name,
                        code,
                    });
                    stop(Number.isInteger(code) && code > 0 ? code : 1);
                }
                if (child === web && child.pid && platform !== "win32") {
                    try {
                        process.kill(-child.pid, "SIGKILL");
                    } catch (error) {
                        if (error?.code !== "ESRCH") result ||= 1;
                    }
                }
            });
            child.once("close", (code) => {
                children.delete(child);
                exited.delete(child);
                const reason = expected.get(child);
                expected.delete(child);
                if (child === primary && code > 0) result = code;
                if (!reason) {
                    log({
                        level: "error",
                        event: "service_exited",
                        service: command.name,
                        code,
                    });
                    const failure =
                        Number.isInteger(code) && code > 0 ? code : 1;
                    if (stopping) result ||= failure;
                    else stop(failure);
                } else if (reason !== "pause" && code > 0) result ||= code;
                close();
                if (draining && child === primary) {
                    draining = false;
                    for (const sibling of children)
                        terminateChild(sibling, shutdownSignal);
                }
                finish();
            });
            return child;
        }
        for (const command of commands) {
            if (stopping) break;
            launch(command);
        }
    });
}

if (
    process.argv[1] &&
    import.meta.url === pathToFileURL(process.argv[1]).href
) {
    try {
        const environment = await releaseEnvironment(
            process.cwd(),
            process.env,
        );
        process.exitCode = await superviseCore(runtimeCommands(environment));
    } catch {
        console.error(
            JSON.stringify({
                level: "error",
                event: "supervisor_configuration_invalid",
            }),
        );
        process.exitCode = 1;
    }
}
