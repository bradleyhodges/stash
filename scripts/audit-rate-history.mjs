import { readFile } from "node:fs/promises";

const history = JSON.parse(
    await readFile(
        new URL(
            "../packages/database/wealth/rate-history-data.json",
            import.meta.url,
        ),
        "utf8",
    ),
);
const mean = (values) =>
    values.reduce((sum, value) => sum + value, 0) / values.length;

// Each origin uses only its prior observations. These overlapping windows use
// today's published dataset, not the historical release vintage of each origin.
const results = Object.values(history.series).map((series) => {
    const constantErrors = [],
        trendErrors = [];
    for (let origin = 24; origin + 12 < series.points.length; origin++) {
        const first = series.points[0],
            current = series.points[origin],
            actual = series.points[origin + 12];
        const years =
            (Date.parse(current.date) - Date.parse(first.date)) /
            (365.25 * 86400000);
        const slope = Math.max(
            -2,
            Math.min(2, (current.rate - first.rate) / years),
        );
        const trend = Math.max(0, Math.min(100, current.rate + slope));
        constantErrors.push(Math.abs(actual.rate - current.rate));
        trendErrors.push(Math.abs(actual.rate - trend));
    }
    return {
        series: series.id,
        origins: constantErrors.length,
        constantRateMeanAbsoluteError: Number(mean(constantErrors).toFixed(6)),
        previousTrendMeanAbsoluteError: Number(mean(trendErrors).toFixed(6)),
    };
});

console.log(
    JSON.stringify(
        {
            source: history.sourceUrl,
            publishedAt: history.publishedAt,
            horizonMonths: 12,
            minimumTrainingMonths: 24,
            errorUnit: "percentage points",
            limitation:
                "Current-vintage benchmark diagnostic with overlapping windows; not a borrower forecast or a calibrated confidence interval.",
            results,
        },
        null,
        2,
    ),
);
