import { randomUUID } from "node:crypto";
import type { EventEmitter } from "node:events";

import { MaintenanceError, type WebControl } from "./maintenance.js";

interface Channel extends EventEmitter {
    connected?: boolean;
    send?(message: unknown, callback: (error: Error | null) => void): boolean;
}

/** Only the parent process IPC channel can acknowledge a stopped/restarted Next process. */
export function createSupervisorControl(
    options: { channel?: Channel; supervised?: boolean } = {},
): WebControl {
    const channel = options.channel ?? process;
    const supported =
        (options.supervised ??
            (process.env.STASH_SUPERVISED === "1" &&
                ["linux", "win32"].includes(process.platform))) &&
        Boolean(channel.send && channel.connected);
    const pending = new Map<
        string,
        { action: "pause" | "resume"; finish(error?: MaintenanceError): void }
    >();
    let closed = false;
    function message(value: unknown) {
        if (!value || typeof value !== "object" || Array.isArray(value)) return;
        const item = value as Record<string, unknown>;
        if (
            item.type !== "stash:maintenance-result" ||
            item.version !== 1 ||
            typeof item.id !== "string" ||
            typeof item.ok !== "boolean"
        )
            return;
        const waiter = pending.get(item.id);
        if (!waiter) return;
        if (
            item.ok &&
            item.state === (waiter.action === "pause" ? "paused" : "running")
        )
            waiter.finish();
        else waiter.finish(new MaintenanceError("unavailable"));
    }
    function disconnect() {
        closed = true;
        for (const waiter of [...pending.values()])
            waiter.finish(new MaintenanceError("unavailable"));
    }
    if (supported) {
        channel.on("message", message);
        channel.on("disconnect", disconnect);
    }
    function request(
        action: "pause" | "resume",
        token: string,
        signal: AbortSignal,
    ): Promise<void> {
        if (!supported)
            return Promise.reject(new MaintenanceError("unsupported"));
        if (closed || !channel.connected)
            return Promise.reject(new MaintenanceError("unavailable"));
        if (signal.aborted)
            return Promise.reject(new MaintenanceError("cancelled"));

        return new Promise<void>((resolve, reject) => {
            const id = randomUUID();
            const abort = () => finish(new MaintenanceError("cancelled"));
            function finish(error?: MaintenanceError) {
                if (!pending.delete(id)) return;
                signal.removeEventListener("abort", abort);
                if (error) reject(error);
                else resolve();
            }
            pending.set(id, { action, finish });
            signal.addEventListener("abort", abort, { once: true });
            try {
                channel.send?.(
                    {
                        type: "stash:maintenance",
                        version: 1,
                        id,
                        token,
                        action,
                    },
                    (error) => {
                        if (error) finish(new MaintenanceError("unavailable"));
                    },
                );
            } catch {
                finish(new MaintenanceError("unavailable"));
            }
        });
    }

    return {
        supported,
        pause: (token, signal) => request("pause", token, signal),
        resume: (token, signal) => request("resume", token, signal),
        close() {
            disconnect();
            channel.off("message", message);
            channel.off("disconnect", disconnect);
        },
    };
}
