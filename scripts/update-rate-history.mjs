/** Refresh with: pnpm --filter @repo/database exec tsx ../../scripts/update-rate-history.mjs */
import { randomUUID } from "node:crypto";
import { readFile, rename, rm, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import {
    assertRateHistoryRefresh,
    parseRbaRateHistory,
    RBA_RATE_HISTORY_URL,
    readRateHistoryCsv,
} from "../packages/database/wealth/rate-history.ts";

/** Download and validate before atomically replacing the last known complete data. */
export async function updateRateHistory({
    destination = new URL(
        "../packages/database/wealth/rate-history-data.json",
        import.meta.url,
    ),
    fetcher = fetch,
    now = new Date(),
} = {}) {
    const signal = AbortSignal.timeout(10_000);
    const response = await fetcher(RBA_RATE_HISTORY_URL, {
        signal,
        redirect: "error",
        headers: { Accept: "text/csv" },
    });
    const data = parseRbaRateHistory(
        await readRateHistoryCsv(response, signal),
        now.toISOString(),
    );
    const previous = JSON.parse(await readFile(destination, "utf8"));
    assertRateHistoryRefresh(previous, data);
    const temporary = new URL(`${destination.href}.${randomUUID()}.tmp`);
    try {
        await writeFile(temporary, `${JSON.stringify(data, null, 4)}\n`, {
            flag: "wx",
        });
        await rename(temporary, destination);
    } finally {
        await rm(temporary, { force: true });
    }
    return data;
}

if (
    process.argv[1] &&
    import.meta.url === pathToFileURL(process.argv[1]).href
) {
    try {
        const data = await updateRateHistory();
        console.log(
            `Updated RBA housing rates through ${data.series.ownerOccupier.points.at(-1).date} (published ${data.publishedAt}).`,
        );
    } catch (error) {
        console.error(
            error instanceof Error
                ? error.message
                : "Rate history update failed",
        );
        process.exitCode = 1;
    }
}
