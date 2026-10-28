import { spawn } from "node:child_process";
import { pathToFileURL } from "node:url";

function port(value, name, fallback) {
    if (value === undefined) return String(fallback);
    if (!/^\d+$/.test(value) || Number(value) < 1 || Number(value) > 65535)
        throw new Error(`${name} must be a port from 1 to 65535`);
    return String(Number(value));
}

/** Build the two processes in the app container without exposing Next on the host. */
export function runtimeCommands(env = process.env) {
    if ((env.NODE_OPTIONS ?? "").includes("react-server"))
        throw new Error(
            "Do not set react-server in NODE_OPTIONS; only core uses that condition",
        );
    const publicPort = port(env.PORT, "PORT", 6350);
    const nextPort = port(env.STASH_NEXT_PORT, "STASH_NEXT_PORT", 6351);
    if (publicPort === nextPort)
        throw new Error("Core and Next must use different ports");
    const common = { ...env, NODE_ENV: env.NODE_ENV ?? "production" };
    const webEnvironment = {
        ...common,
        PORT: nextPort,
        HOSTNAME: "127.0.0.1",
        HOST: "127.0.0.1",
    };
    delete webEnvironment.MIGRATION_DATABASE_URL;
    return [
        {
            name: "core",
            args: ["--conditions=react-server", "apps/server/dist/index.js"],
            env: {
                ...common,
                PORT: publicPort,
                HOST: env.HOST ?? "0.0.0.0",
                NEXT_ORIGIN: `http://127.0.0.1:${nextPort}`,
            },
        },
        { name: "web", args: ["apps/web/server.js"], env: webEnvironment },
    ];
}

/**
 * Supervise an ordered restart unit. The first process drains before its upstreams stop.
 * An unexpected exit fails the whole unit, including when the child exits with code zero.
 */
export function superviseCore(
    commands,
    {
        graceMs = 25_000,
        signals = process,
        spawnChild = spawn,
        log = (event) => console.error(JSON.stringify(event)),
    } = {},
) {
    if (!commands.length || !Number.isSafeInteger(graceMs) || graceMs < 1)
        throw new Error(
            "A service and a positive shutdown deadline are required",
        );

    return new Promise((resolve) => {
        const children = new Set();
        const terminationRequested = new Set();
        let primary;
        let stopping = false;
        let draining = false;
        let result = 0;
        let deadline;
        let signal = "SIGTERM";

        function terminateChild(child, requestedSignal) {
            terminationRequested.add(child);
            child.kill(requestedSignal);
        }

        function finish() {
            if (children.size) return;
            clearTimeout(deadline);
            signals.removeListener("SIGTERM", terminate);
            signals.removeListener("SIGINT", interrupt);
            resolve(result);
        }

        function stop(code, requestedSignal = "SIGTERM", drain = false) {
            if (stopping) return;
            stopping = true;
            draining = drain;
            result = code;
            signal = requestedSignal;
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

        const terminate = () => stop(0, "SIGTERM", true);
        const interrupt = () => stop(0, "SIGINT", true);
        signals.on("SIGTERM", terminate);
        signals.on("SIGINT", interrupt);

        for (const command of commands) {
            if (stopping) break;
            let child;
            try {
                child = spawnChild(process.execPath, command.args, {
                    stdio: "inherit",
                    env: command.env,
                    windowsHide: true,
                });
            } catch {
                log({
                    level: "error",
                    event: "service_spawn_failed",
                    service: command.name,
                });
                stop(1);
                break;
            }
            primary ??= child;
            children.add(child);
            child.once("error", () => {
                log({
                    level: "error",
                    event: "service_spawn_failed",
                    service: command.name,
                });
                result ||= 1;
                stop(1);
            });
            child.once("close", (code) => {
                children.delete(child);
                const expected = terminationRequested.delete(child);
                if (!expected) {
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
                } else if (code > 0) result ||= code;
                if (draining && child === primary) {
                    draining = false;
                    for (const sibling of children)
                        terminateChild(sibling, signal);
                }
                finish();
            });
        }
    });
}

if (
    process.argv[1] &&
    import.meta.url === pathToFileURL(process.argv[1]).href
) {
    try {
        process.exitCode = await superviseCore(runtimeCommands());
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
