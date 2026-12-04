import { spawn } from "node:child_process";
import { open, unlink } from "node:fs/promises";
import { Writable } from "node:stream";
import { pipeline } from "node:stream/promises";

type FailureCode =
    | "command_not_found"
    | "command_failed"
    | "cancelled"
    | "timeout"
    | "output_failed";

/** Safe process diagnostics: never carry stderr, connection strings or executable arguments. */
export class BackupProcessError extends Error {
    constructor(
        readonly code: FailureCode,
        readonly exitCode?: number,
        options?: ErrorOptions,
    ) {
        super(`Backup database operation failed (${code})`, options);
        this.name = "BackupProcessError";
    }
}

/** Run one PostgreSQL tool without a shell, draining its streams and bounding its lifetime. */
export async function runBackupProcess(options: {
    executable: string;
    args: readonly string[];
    env: Record<string, string | undefined>;
    output?: string | Writable;
    signal?: AbortSignal;
    timeoutMs: number;
}): Promise<{ hasWarnings: boolean }> {
    if (
        !Number.isSafeInteger(options.timeoutMs) ||
        options.timeoutMs < 1 ||
        options.timeoutMs > 3_600_000
    )
        throw new Error("Invalid backup process timeout");
    if (options.signal?.aborted) throw new BackupProcessError("cancelled");
    const filePath =
        typeof options.output === "string" ? options.output : undefined;
    const file = filePath
        ? await open(filePath, "wx", 0o600).catch((cause: unknown) => {
              throw new BackupProcessError("output_failed", undefined, {
                  cause,
              });
          })
        : undefined;
    const output =
        file?.createWriteStream({ autoClose: true, flush: true }) ??
        (typeof options.output === "string" ? undefined : options.output) ??
        new Writable({
            write(_chunk, _encoding, done) {
                done();
            },
        });
    let child: ReturnType<typeof spawn> | undefined;
    let failure: BackupProcessError | undefined;
    let killTimer: ReturnType<typeof setTimeout> | undefined;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    let hasWarnings = false;
    const stop = (code: FailureCode, cause?: unknown) => {
        failure ??= new BackupProcessError(code, undefined, { cause });
        if (child && child.exitCode === null && child.signalCode === null) {
            child.kill("SIGTERM");
            killTimer ??= setTimeout(() => child?.kill("SIGKILL"), 2000);
            killTimer.unref();
        }
    };
    const cancel = () => stop("cancelled");
    try {
        child = spawn(options.executable, [...options.args], {
            env: { NODE_ENV: "production", ...options.env },
            stdio: ["ignore", "pipe", "pipe"],
            windowsHide: true,
        });
        const running = child;
        const ended = new Promise<void>((done) => {
            running.once("error", (error) => {
                failure ??= new BackupProcessError(
                    "code" in error && error.code === "ENOENT"
                        ? "command_not_found"
                        : "command_failed",
                    undefined,
                    { cause: error },
                );
            });
            running.once("close", (code) => {
                if (code !== 0)
                    failure ??= new BackupProcessError(
                        "command_failed",
                        code ?? undefined,
                    );
                done();
            });
        });
        running.stderr?.on("data", () => {
            hasWarnings = true;
        });
        options.signal?.addEventListener("abort", cancel, { once: true });
        if (options.signal?.aborted) cancel();
        timeout = setTimeout(() => stop("timeout"), options.timeoutMs);
        timeout.unref();
        if (!running.stdout) throw new BackupProcessError("command_failed");
        const copied = pipeline(running.stdout, output).catch(
            (error: unknown) => stop("output_failed", error),
        );
        await Promise.all([ended, copied]);
        if (failure) throw failure;

        return { hasWarnings };
    } catch (error) {
        output.destroy();
        if (file && filePath) {
            await file.close();
            try {
                await unlink(filePath);
            } catch (cleanupError) {
                throw new AggregateError(
                    [error, cleanupError],
                    "Incomplete database dump could not be removed",
                );
            }
        }
        throw error instanceof BackupProcessError
            ? error
            : new BackupProcessError("output_failed", undefined, {
                  cause: error,
              });
    } finally {
        if (timeout) clearTimeout(timeout);
        if (killTimer) clearTimeout(killTimer);
        options.signal?.removeEventListener("abort", cancel);
        await file?.close();
    }
}
