import rateHistoryData from "./rate-history-data.json" with { type: "json" };

export interface RateHistoryPoint {
    date: string;
    /** Annual percentage rate, not a fraction. */
    rate: number;
}

export interface RateHistorySeries {
    id: string;
    label: string;
    points: RateHistoryPoint[];
}

export interface RateHistoryData {
    sourceUrl: string;
    publishedAt: string;
    retrievedAt: string;
    series: {
        ownerOccupier: RateHistorySeries;
        investor: RateHistorySeries;
    };
}

export const RBA_RATE_HISTORY_URL =
    "https://www.rba.gov.au/statistics/tables/csv/f5-data.csv";
export const RATE_HISTORY_MAX_BYTES = 2 * 1024 * 1024;
const MINIMUM_MONTHS = 60;
const MAXIMUM_MONTHS = 1200;
const MONTHS = [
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
const SERIES = {
    ownerOccupier: {
        id: "FILRHLBVS",
        label: "RBA standard variable housing rate — owner-occupier",
        start: "2010-01-31",
    },
    investor: {
        id: "FILRHLBVSI",
        label: "RBA standard variable housing rate — investor",
        // RBA did not publish this separate investor series before August 2015.
        start: "2015-08-31",
    },
} as const;

export const bundledRateHistory: RateHistoryData = rateHistoryData;

/** Parse quoted RBA CSV fields without accepting malformed or oversized records. */
const csvRows = (csv: string): string[][] => {
    if (new TextEncoder().encode(csv).byteLength > RATE_HISTORY_MAX_BYTES)
        throw new Error("Rate history exceeds the size limit");
    const rows: string[][] = [];
    let row: string[] = [],
        field = "",
        quoted = false,
        closed = false;
    const finishField = () => {
        row.push(field.trim());
        field = "";
        closed = false;
        if (row.length > 100) throw new Error("Too many rate history columns");
    };
    for (let index = 0; index < csv.length; index++) {
        const char = csv[index];
        if (quoted) {
            if (char === '"') {
                if (csv[index + 1] === '"') {
                    field += '"';
                    index++;
                } else {
                    quoted = false;
                    closed = true;
                }
            } else field += char;
        } else if (char === '"') {
            if (field || closed) throw new Error("Malformed rate history CSV");
            quoted = true;
        } else if (char === ",") finishField();
        else if (char === "\n" || char === "\r") {
            finishField();
            if (row.some(Boolean)) rows.push(row);
            row = [];
            if (char === "\r" && csv[index + 1] === "\n") index++;
            if (rows.length > 2500)
                throw new Error("Too many rate history rows");
        } else {
            if (closed && char.trim())
                throw new Error("Malformed quoted CSV field");
            field += char;
        }
    }
    if (quoted) throw new Error("Unclosed rate history CSV field");
    finishField();
    if (row.some(Boolean)) rows.push(row);

    return rows;
};

/** Parses the provider's English month labels as ISO dates. */
const rbaDate = (value: string): string => {
    const match = /^(\d{2})-([A-Z][a-z]{2})-(\d{4})$/.exec(value);
    if (!match) throw new Error("Invalid RBA date");

    const day = Number(match[1]);
    const month = MONTHS.indexOf(match[2]);
    const year = Number(match[3]);
    if (month < 0 || year < 1900 || year > 2200)
        throw new Error("Invalid RBA date");

    // Reject dates that JavaScript would otherwise roll into another month
    const date = new Date(Date.UTC(year, month, day));
    if (date.getUTCMonth() !== month || date.getUTCDate() !== day)
        throw new Error("Invalid RBA date");

    return date.toISOString().slice(0, 10);
};

const monthIndex = (date: string): number =>
    Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7));

/** Validate the official F5 headers and complete monthly histories, retaining only genuine observations. */
export const parseRbaRateHistory = (
    csv: string,
    retrievedAt: string,
): RateHistoryData => {
    if (
        !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(retrievedAt) ||
        !Number.isFinite(Date.parse(retrievedAt)) ||
        new Date(retrievedAt).toISOString() !== retrievedAt
    )
        throw new Error("Invalid rate history retrieval timestamp");

    const rows = csvRows(csv.replace(/^\uFEFF/, ""));
    const headerIndex = rows.findIndex((row) => row[0] === "Series ID");
    if (headerIndex < 0) throw new Error("Missing RBA series IDs");

    /** Reads a single named metadata row preceding the observations. */
    const metadata = (name: string): string[] => {
        const matches = rows
            .slice(0, headerIndex + 1)
            .filter((row) => row[0] === name);
        if (matches.length !== 1)
            throw new Error("Missing or duplicate RBA metadata");

        return matches[0];
    };

    const ids = metadata("Series ID");
    const frequency = metadata("Frequency");
    const units = metadata("Units");
    const publication = metadata("Publication date");
    const result: RateHistoryData = {
        sourceUrl: RBA_RATE_HISTORY_URL,
        retrievedAt,
        publishedAt: "",
        series: {
            ownerOccupier: {
                id: SERIES.ownerOccupier.id,
                label: SERIES.ownerOccupier.label,
                points: [],
            },
            investor: {
                id: SERIES.investor.id,
                label: SERIES.investor.label,
                points: [],
            },
        },
    };

    // Require the known series, monthly cadence and original rate units before parsing values
    const keys = ["ownerOccupier", "investor"] as const;
    const columns = keys.map((key) => {
        const column = ids.indexOf(SERIES[key].id);
        if (column < 1 || ids.lastIndexOf(SERIES[key].id) !== column)
            throw new Error("Missing or duplicate required RBA series");
        if (
            frequency[column] !== "Monthly" ||
            units[column] !== "Per cent per annum"
        )
            throw new Error("Unexpected RBA frequency or units");
        const publishedAt = rbaDate(publication[column] ?? "");
        if (
            publishedAt > retrievedAt.slice(0, 10) ||
            (result.publishedAt && result.publishedAt !== publishedAt)
        )
            throw new Error("Inconsistent or future RBA publication date");
        result.publishedAt = publishedAt;

        return { key, column };
    });

    // Preserve chronology and reject gaps rather than interpolating missing observations
    let previousDate = "";
    for (const row of rows.slice(headerIndex + 1)) {
        const date = rbaDate(row[0]);
        const nextDay = new Date(`${date}T00:00:00Z`);
        nextDay.setUTCDate(nextDay.getUTCDate() + 1);
        if (nextDay.getUTCDate() !== 1)
            throw new Error("RBA observation must be at month end");
        if (date <= previousDate)
            throw new Error("Duplicate or out-of-order RBA observations");
        if (date > result.publishedAt || date > retrievedAt.slice(0, 10))
            throw new Error("Future RBA observation");
        previousDate = date;
        for (const { key, column } of columns) {
            if (date < SERIES[key].start) continue;
            const value = row[column] ?? "";
            if (!/^\d+(?:\.\d+)?$/.test(value))
                throw new Error("Missing or invalid RBA rate");
            const rate = Number(value);
            if (!Number.isFinite(rate) || rate > 30)
                throw new Error("RBA rate is outside the supported range");
            const points = result.series[key].points;
            const previous = points.at(-1);
            if (
                (!previous && date !== SERIES[key].start) ||
                (previous && monthIndex(date) - monthIndex(previous.date) !== 1)
            )
                throw new Error("Incomplete monthly RBA history");
            points.push({ date, rate });
        }
    }

    for (const key of keys) {
        const points = result.series[key].points;
        if (points.length < MINIMUM_MONTHS || points.length > MAXIMUM_MONTHS)
            throw new Error("Insufficient or excessive RBA history");
        if (
            monthIndex(result.publishedAt) -
                monthIndex(points.at(-1)?.date ?? "") >
            2
        )
            throw new Error(
                "RBA history is incomplete for its publication date",
            );
    }

    return result;
};

/** Allow corrected observations but never replace complete history with an older or shorter download. */
export const assertRateHistoryRefresh = (
    previous: RateHistoryData,
    next: RateHistoryData,
): void => {
    if (next.publishedAt < previous.publishedAt)
        throw new Error("RBA publication is older than the bundled history");

    for (const key of ["ownerOccupier", "investor"] as const) {
        const before = previous.series[key];
        const after = next.series[key];
        if (
            after.id !== before.id ||
            after.points.length < before.points.length ||
            after.points[0]?.date !== before.points[0]?.date ||
            (after.points.at(-1)?.date ?? "") <
                (before.points.at(-1)?.date ?? "")
        )
            throw new Error("RBA refresh would shorten the existing history");
    }
};

/** Bound decoded download bytes even when Content-Length is absent or incorrect. */
export const readRateHistoryCsv = async (
    response: Response,
    signal?: AbortSignal,
): Promise<string> => {
    if (!response.ok || !response.body) {
        void response.body?.cancel().catch(() => undefined);
        throw new Error("RBA download failed");
    }
    if (
        Number(response.headers.get("content-length")) > RATE_HISTORY_MAX_BYTES
    ) {
        void response.body.cancel().catch(() => undefined);
        throw new Error("RBA download exceeds the size limit");
    }
    signal?.throwIfAborted();
    const reader = response.body.getReader();
    const decoder = new TextDecoder("utf-8", { fatal: true });
    let rejectAbort: (reason: unknown) => void = () => undefined;
    const aborted = new Promise<never>((_resolve, reject) => {
        rejectAbort = reject;
    });
    const onAbort = () => rejectAbort(new Error("RBA download timed out"));
    signal?.addEventListener("abort", onAbort, { once: true });
    let size = 0,
        csv = "";
    try {
        for (;;) {
            const { value, done } = await Promise.race([
                reader.read(),
                aborted,
            ]);
            if (done) break;
            size += value.byteLength;
            if (size > RATE_HISTORY_MAX_BYTES)
                throw new Error("RBA download exceeds the size limit");
            csv += decoder.decode(value, { stream: true });
        }

        return csv + decoder.decode();
    } catch (error) {
        // A cached response may be teed; cancellation can wait for the other branch indefinitely.
        void reader.cancel().catch(() => undefined);
        throw error;
    } finally {
        signal?.removeEventListener("abort", onAbort);
        reader.releaseLock();
    }
};
