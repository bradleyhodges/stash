const REPORTING_DATE_FORMATTER = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Australia/Perth",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
});

/** Fixed reporting timezone keeps bank observations and wealth snapshots on the same day. */
export const wealthToday = (now: Date = new Date()): string =>
    REPORTING_DATE_FORMATTER.format(now);
