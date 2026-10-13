/** Fixed reporting timezone keeps bank observations and wealth snapshots on the same day. */
export const wealthToday = (now = new Date()) =>
    new Intl.DateTimeFormat("en-CA", {
        timeZone: "Australia/Perth",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
    }).format(now);
