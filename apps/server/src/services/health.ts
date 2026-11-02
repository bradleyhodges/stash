/** Probe supervised Next with a bounded response and no redirects or external network policy. */
export const webHealthy = async (
    origin: URL,
    signal: AbortSignal,
): Promise<boolean> => {
    let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
    try {
        const response = await fetch(new URL("/health", origin), {
            redirect: "error",
            signal: AbortSignal.any([signal, AbortSignal.timeout(3000)]),
        });
        reader = response.body?.getReader();
        if (response.status !== 200 || !reader) return false;

        // The only successful payload is two bytes; a wrong route cannot allocate an unbounded body.
        const bytes: number[] = [];
        while (true) {
            const chunk = await reader.read();
            if (chunk.done) break;
            if (bytes.length + chunk.value.length > 2) return false;
            bytes.push(...chunk.value);
        }
        return bytes.length === 2 && bytes[0] === 79 && bytes[1] === 75;
    } catch {
        return false;
    } finally {
        await reader?.cancel().catch(() => {});
        reader?.releaseLock();
    }
};
