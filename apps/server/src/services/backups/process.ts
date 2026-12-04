import { spawn } from "node:child_process";
import { open, unlink } from "node:fs/promises";
import { Readable, Writable } from "node:stream";
import { pipeline } from "node:stream/promises";

type FailureCode =
    | "command_not_found"
    | "command_failed"
    | "cancelled"
    | "timeout"
    | "input_failed"
    | "output_failed";

const peerClosedCodes = new Set(["EOF", "EPIPE", "ERR_STREAM_PREMATURE_CLOSE"]);
export const childPasswordDescriptor = 3;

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

/** Keep executable lookup errors distinct from failures writing the backup. */
const processStartError = (cause: unknown): BackupProcessError =>
    new BackupProcessError(
        cause instanceof Error &&
            "code" in cause &&
            (cause.code === "ENOENT" || cause.code === "ENOTDIR")
            ? "command_not_found"
            : "command_failed",
        undefined,
        { cause },
    );

/** Run one PostgreSQL tool without a shell, draining its streams and bounding its lifetime. */
export async function runBackupProcess(options: {
    executable: string;
    args: readonly string[];
    env: Record<string, string | undefined>;
    input?: (signal: AbortSignal) => AsyncIterable<Uint8Array>;
    /** Inherit an anonymous PostgreSQL password file at descriptor 3. */
    passwordDescriptor?: number;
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
    let completeInput = false;
    let closedInput: BackupProcessError | undefined;
    const inputAbort = new AbortController();
    const stop = (code: FailureCode, cause?: unknown) => {
        failure ??= new BackupProcessError(code, undefined, { cause });
        inputAbort.abort();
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
            stdio: [
                options.input ? "pipe" : "ignore",
                "pipe",
                "pipe",
                ...(options.passwordDescriptor === undefined
                    ? []
                    : [options.passwordDescriptor]),
            ],
            windowsHide: true,
        });
        const running = child;
        const ended = new Promise<void>((done) => {
            running.once("error", (error) => {
                failure ??= processStartError(error);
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
        const input = options.input;
        if (input && running.stdin) {
            const readInput = async function* () {
                yield* input(inputAbort.signal);
            };
            void pipeline(
                Readable.from(readInput(), { objectMode: false }),
                running.stdin,
                { signal: inputAbort.signal },
            ).then(
                () => {
                    completeInput = true;
                },
                (error: unknown) => {
                    if (inputAbort.signal.aborted) return;
                    if (
                        error instanceof Error &&
                        "code" in error &&
                        typeof error.code === "string" &&
                        peerClosedCodes.has(error.code)
                    ) {
                        // The child supplies its own failure status when it closes the pipe.
                        closedInput = new BackupProcessError(
                            "input_failed",
                            undefined,
                            {
                                cause: error,
                            },
                        );
                        return;
                    }
                    stop("input_failed", error);
                },
            );
        }

        // After the process closes, a stalled input iterator must not extend the deadline.
        await Promise.all([ended, copied]);
        if (failure) throw failure;
        if (input && !completeInput)
            throw closedInput ?? new BackupProcessError("input_failed");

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
        if (error instanceof BackupProcessError) throw error;

        // Node can throw before returning a child, without emitting a process error.
        if (!child) throw processStartError(error);

        throw new BackupProcessError("output_failed", undefined, {
            cause: error,
        });
    } finally {
        inputAbort.abort();
        if (timeout) clearTimeout(timeout);
        if (killTimer) clearTimeout(killTimer);
        options.signal?.removeEventListener("abort", cancel);
        await file?.close();
    }
}
