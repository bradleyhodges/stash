import assert from "node:assert/strict";
import {
    mkdtemp,
    readdir,
    readFile,
    rm,
    rmdir,
    writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";

import {
    assertRateHistoryRefresh,
    bundledRateHistory,
    parseRbaRateHistory,
    RATE_HISTORY_MAX_BYTES,
    type RateHistoryData,
    RBA_RATE_HISTORY_URL,
    readRateHistoryCsv,
} from "../wealth/rate-history";

const RETRIEVED_AT = new Date(
    Date.parse(bundledRateHistory.retrievedAt) + 86_400_000,
).toISOString();
const firstOwnerRate = bundledRateHistory.series.ownerOccupier.points[0].rate;
const months = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
];
const formatDate = (date: string) =>
    `${date.slice(8, 10)}-${months[Number(date.slice(5, 7)) - 1]}-${date.slice(0, 4)}`;
const fixture = (data = bundledRateHistory) =>
    [
        'Title,"Owner, standard",Investor',
        "Frequency,Monthly,Monthly",
        "Units,Per cent per annum,Per cent per annum",
        `Publication date,${formatDate(data.publishedAt)},${formatDate(data.publishedAt)}`,
        `Series ID,${data.series.ownerOccupier.id},${data.series.investor.id}`,
        ...data.series.ownerOccupier.points.map(
            ({ date, rate }) =>
                `${formatDate(date)},${rate},${data.series.investor.points.find((point) => point.date === date)?.rate ?? ""}`,
        ),
    ].join("\n");

test("bundled data retains the official series, actual inception dates and current publication", () => {
    const data = parseRbaRateHistory(`\uFEFF${fixture()}\n\n`, RETRIEVED_AT);
    assert.equal(data.sourceUrl, RBA_RATE_HISTORY_URL);
    assert.equal(data.publishedAt, bundledRateHistory.publishedAt);
    assert.equal(data.retrievedAt, RETRIEVED_AT);
    assert.deepEqual(data.series, bundledRateHistory.series);
    assert.ok(data.series.ownerOccupier.points.length >= 201);
    assert.ok(data.series.investor.points.length >= 134);
    assert.equal(data.series.ownerOccupier.id, "FILRHLBVS");
    assert.equal(data.series.investor.id, "FILRHLBVSI");
    assert.equal(data.series.ownerOccupier.points[0].date, "2010-01-31");
    assert.equal(data.series.investor.points[0].date, "2015-08-31");
    assert.equal(
        data.series.ownerOccupier.points.at(-1)?.date,
        data.series.investor.points.at(-1)?.date,
    );
});

test("finds series by exact ID when columns move and tolerates quoted metadata", () => {
    const csv = fixture()
        .split("\n")
        .slice(1)
        .map((line) => {
            const [label, owner, investor] = line.split(",");

            return `${label},${investor},${owner}`;
        })
        .join("\r\n");
    assert.deepEqual(
        parseRbaRateHistory(csv, RETRIEVED_AT).series,
        bundledRateHistory.series,
    );
    const quoted = fixture().replace(
        '"Owner, standard"',
        '"Owner, ""standard"""',
    );
    assert.deepEqual(
        parseRbaRateHistory(quoted, RETRIEVED_AT).series,
        bundledRateHistory.series,
    );
});

test("rejects malformed headers, dates, rates and incomplete monthly observations", () => {
    const csv = fixture();
    const firstOwnerRow = `31-Jan-2010,${firstOwnerRate},`;
    const future = new Date(Date.parse(RETRIEVED_AT) + 366 * 86_400_000)
        .toISOString()
        .slice(0, 10);
    const lastRow = csv.split("\n").at(-1);
    const cases: [string, string][] = [
        ["missing series", csv.replace("FILRHLBVS,", "UNKNOWN,")],
        ["duplicate series", csv.replace("FILRHLBVSI", "FILRHLBVS")],
        ["wrong units", csv.replace("Per cent per annum", "Ratio")],
        ["wrong frequency", csv.replace("Monthly", "Daily")],
        ["duplicate metadata", `Frequency,Monthly,Monthly\n${csv}`],
        ["invalid day", csv.replace("28-Feb-2010", "31-Feb-2010")],
        ["not month end", csv.replace("31-Jan-2010", "30-Jan-2010")],
        ["duplicate observation", `${csv}\n${lastRow}`],
        ["conflicting duplicate", `${csv}\n${lastRow?.split(",")[0]},1,1`],
        ["out of order", csv.replace("31-Jan-2010", "31-Mar-2010")],
        ["internal gap", csv.replace(/\n28-Feb-2010[^\n]+/, "")],
        ["shortened start", csv.replace(/\n31-Jan-2010[^\n]+/, "")],
        ["missing owner value", csv.replace(firstOwnerRow, "31-Jan-2010,,")],
        ["negative rate", csv.replace(firstOwnerRow, "31-Jan-2010,-1,")],
        ["rate out of bounds", csv.replace(firstOwnerRow, "31-Jan-2010,31,")],
        ["nonfinite rate", csv.replace(firstOwnerRow, "31-Jan-2010,Infinity,")],
        [
            "ambiguous numeric rate",
            csv.replace(firstOwnerRow, "31-Jan-2010,6.64abc,"),
        ],
        [
            "future publication",
            csv.replaceAll(
                formatDate(bundledRateHistory.publishedAt),
                formatDate(future),
            ),
        ],
        [
            "future observation",
            `${csv}\n31-Dec-${Number(future.slice(0, 4)) + 1},8.77,9.35`,
        ],
        ["unterminated quote", `${csv}\n"`],
        [
            "garbage after quote",
            csv.replace('"Owner, standard"', '"Owner, standard"garbage'),
        ],
        ["missing investor history", csv.split("\n").slice(0, 80).join("\n")],
        [
            "publication inconsistent with tail",
            csv.split("\n").slice(0, -5).join("\n"),
        ],
    ];
    for (const [reason, invalid] of cases)
        assert.throws(
            () => parseRbaRateHistory(invalid, RETRIEVED_AT),
            Error,
            reason,
        );
    assert.throws(() => parseRbaRateHistory(csv, "2026-02-31T00:00:00.000Z"));
    assert.throws(() => parseRbaRateHistory(csv, "not-a-timestamp"));
    assert.throws(() =>
        parseRbaRateHistory(
            "x".repeat(RATE_HISTORY_MAX_BYTES + 1),
            RETRIEVED_AT,
        ),
    );
});

test("refresh permits legitimate corrections but rejects older or shortened histories", () => {
    const corrected = structuredClone(bundledRateHistory);
    corrected.series.ownerOccupier.points[0].rate += 0.01;
    assert.doesNotThrow(() =>
        assertRateHistoryRefresh(bundledRateHistory, corrected),
    );
    const truncated = structuredClone(bundledRateHistory);
    truncated.series.investor.points.pop();
    assert.throws(() =>
        assertRateHistoryRefresh(bundledRateHistory, truncated),
    );
    const older = { ...bundledRateHistory, publishedAt: "2026-09-08" };
    assert.throws(() => assertRateHistoryRefresh(bundledRateHistory, older));
});

test("bounded download rejects HTTP errors, oversized streams and invalid UTF-8", async () => {
    assert.equal(await readRateHistoryCsv(new Response(fixture())), fixture());
    await assert.rejects(
        readRateHistoryCsv(new Response("unavailable", { status: 503 })),
    );
    await assert.rejects(
        readRateHistoryCsv(
            new Response("small", {
                headers: {
                    "content-length": String(RATE_HISTORY_MAX_BYTES + 1),
                },
            }),
        ),
    );
    let cancelled = false;
    const oversized = new ReadableStream<Uint8Array>({
        start(controller) {
            controller.enqueue(new Uint8Array(RATE_HISTORY_MAX_BYTES + 1));
        },
        cancel() {
            cancelled = true;
        },
    });
    await assert.rejects(readRateHistoryCsv(new Response(oversized)));
    assert.equal(cancelled, true);
    await assert.rejects(
        readRateHistoryCsv(new Response(new Uint8Array([0xff]))),
    );
});

test("a timed-out body returns even when a cached response clone is still waiting", async () => {
    const controller = new AbortController();
    const response = new Response(new ReadableStream<Uint8Array>());
    const clone = response.clone();
    const download = readRateHistoryCsv(response, controller.signal);
    const rejected = assert.rejects(download, /timed out/);
    controller.abort();
    await rejected;
    await clone.body?.cancel();
});

test("updater leaves last known data intact after download, parse or truncation failures", async () => {
    const { updateRateHistory } = (await import(
        new URL("../../../scripts/update-rate-history.mjs", import.meta.url)
            .href
    )) as {
        updateRateHistory: (options: {
            destination: URL;
            fetcher: typeof fetch;
            now: Date;
        }) => Promise<RateHistoryData>;
    };
    const directory = await mkdtemp(join(tmpdir(), "stash-rate-history-"));
    const destination = pathToFileURL(join(directory, "rates.json"));
    const original = JSON.stringify(bundledRateHistory);
    await writeFile(destination, original);
    const options = { destination, now: new Date(RETRIEVED_AT) };
    try {
        for (const fetcher of [
            async () => {
                throw new Error("offline");
            },
            async () => new Response("malformed"),
            async () =>
                new Response(fixture().split("\n").slice(0, -1).join("\n")),
        ]) {
            await assert.rejects(updateRateHistory({ ...options, fetcher }));
            assert.equal(await readFile(destination, "utf8"), original);
            assert.deepEqual(await readdir(directory), ["rates.json"]);
        }
        const corrected = fixture().replace(
            `31-Jan-2010,${firstOwnerRate},`,
            `31-Jan-2010,${firstOwnerRate + 0.01},`,
        );
        await updateRateHistory({
            ...options,
            fetcher: async () => new Response(corrected),
        });
        const updated = JSON.parse(
            await readFile(destination, "utf8"),
        ) as RateHistoryData;
        assert.equal(
            updated.series.ownerOccupier.points[0].rate,
            firstOwnerRate + 0.01,
        );
        assert.equal(updated.retrievedAt, RETRIEVED_AT);
        assert.deepEqual(await readdir(directory), ["rates.json"]);
    } finally {
        await rm(destination, { force: true });
        await rmdir(directory);
    }
});
