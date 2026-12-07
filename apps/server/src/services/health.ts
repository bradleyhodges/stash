const PROBE_TIMEOUT_MS = 3_000;

const READY_PAYLOAD = [0x4f, 0x4b] as const; // ASCII "OK"

/**
 * Probes the supervised web process for its exact readiness response.
 *
 * @param origin - The origin of the supervised process.
 * @param signal - The caller's cancellation signal.
 *
 * @returns Whether the process reported readiness before the probe deadline.
 */
export const webHealthy = async (
    origin: URL,
    signal: AbortSignal,
): Promise<boolean> => {
    let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;

    try {
        // Probe only the configured process and bound the time spent waiting for it
        const response = await fetch(new URL("/health", origin), {
            redirect: "error",
            signal: AbortSignal.any([
                signal,
                AbortSignal.timeout(PROBE_TIMEOUT_MS),
            ]),
        });
        reader = response.body?.getReader();
        if (response.status !== 200 || !reader) return false;

        // Reject oversized responses before appending their chunks
        const bytes: number[] = [];
        while (true) {
            const chunk = await reader.read();
            if (chunk.done) break;
            if (bytes.length + chunk.value.length > READY_PAYLOAD.length)
                return false;

            bytes.push(...chunk.value);
        }

        return (
            bytes.length === READY_PAYLOAD.length &&
            bytes.every((byte, index) => byte === READY_PAYLOAD[index])
        );
    } catch {
        return false;
    } finally {
        // An errored stream can reject cancellation while still holding its reader lock
        await reader?.cancel().catch(() => {});
        reader?.releaseLock();
    }
};
