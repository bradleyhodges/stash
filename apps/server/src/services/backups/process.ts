import { spawn } from "node:child_process";
import { open, unlink } from "node:fs/promises";
import { Readable, Writable } from "node:stream";
import { pipeline } from "node:stream/promises";

const MAX_PROCESS_TIMEOUT_MS = 3_600_000;
const TERMINATION_GRACE_MS = 2_000;
const CHILD_PASSWORD_DESCRIPTOR = 3;
const PEER_CLOSED_CODES = new Set([
    "EOF",
    "EPIPE",
    "ERR_STREAM_PREMATURE_CLOSE",
]);

export { CHILD_PASSWORD_DESCRIPTOR as childPasswordDescriptor };

type FailureCode =
    | "command_not_found"
    | "command_failed"
    | "cancelled"
    | "timeout"
    | "input_failed"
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

/**
 * Classify launch errors without copying private process arguments into the message.
 *
 * @param cause - The failure raised by Node when starting the child.
 *
 * @returns The backup process error with its original cause.
 */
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

interface BackupProcessOptions {
    executable: string;
    args: readonly string[];
    env: Record<string, string | undefined>;
    input?: (signal: AbortSignal) => AsyncIterable<Uint8Array>;
    /** Inherit an anonymous PostgreSQL password file at descriptor 3. */
    passwordDescriptor?: number;
    output?: string | Writable;
    signal?: AbortSignal;
    timeoutMs: number;
}

/**
 * Run a PostgreSQL tool without a shell and manage its streams under one deadline.
 *
 * @param options - The executable, arguments, private environment and I/O destinations.
 *
 * @returns Whether the tool wrote diagnostic output to stderr.
 *
 * @throws {BackupProcessError} If the tool fails, times out or is cancelled.
 */
export const runBackupProcess = async (
    options: BackupProcessOptions,
): Promise<{ hasWarnings: boolean }> => {
    // Validate the deadline and cancellation before creating an output destination
    if (
        !Number.isSafeInteger(options.timeoutMs) ||
        options.timeoutMs < 1 ||
        options.timeoutMs > MAX_PROCESS_TIMEOUT_MS
    )
        throw new Error("Invalid backup process timeout");
    if (options.signal?.aborted) throw new BackupProcessError("cancelled");

    // Open file outputs exclusively so failed runs cannot overwrite an existing dump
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

    /**
     * Record the first failure and stop native work and the input producer.
     *
     * @param code - The subsystem that ended the operation.
     * @param cause - The original error when available.
     */
    const stop = (code: FailureCode, cause?: unknown): void => {
        failure ??= new BackupProcessError(code, undefined, { cause });
        inputAbort.abort();
        if (child && child.exitCode === null && child.signalCode === null) {
            child.kill("SIGTERM");
            killTimer ??= setTimeout(
                () => child?.kill("SIGKILL"),
                TERMINATION_GRACE_MS,
            );
            killTimer.unref();
        }
    };
    const cancel = (): void => stop("cancelled");

    try {
        // Inherit only the explicitly selected streams and anonymous password descriptor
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

        // Collect process status while draining diagnostics without retaining stderr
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

        // Move binary data through the child's streams with backpressure
        const copied = pipeline(running.stdout, output).catch(
            (error: unknown) => stop("output_failed", error),
        );
        const input = options.input;
        if (input && running.stdin) {
            /** Defer input construction until the pipeline starts consuming it. */
            const readInput = async function* (): AsyncGenerator<Uint8Array> {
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
                        PEER_CLOSED_CODES.has(error.code)
                    ) {
                        // Let the child's exit status explain a peer-closed pipe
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

        // Wait for process close and output without letting a stalled input extend the deadline
        await Promise.all([ended, copied]);
        if (failure) throw failure;
        if (input && !completeInput)
            throw closedInput ?? new BackupProcessError("input_failed");

        return { hasWarnings };
    } catch (error) {
        // Remove only an incomplete output created by this invocation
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

        // Node can throw before returning a child or emitting a process error
        if (!child) throw processStartError(error);

        throw new BackupProcessError("output_failed", undefined, {
            cause: error,
        });
    } finally {
        // Release process timers, caller listeners and file handles on every exit
        inputAbort.abort();
        if (timeout) clearTimeout(timeout);
        if (killTimer) clearTimeout(killTimer);
        options.signal?.removeEventListener("abort", cancel);
        await file?.close();
    }
};
