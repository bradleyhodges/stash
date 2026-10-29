/** Calendar-anchored recurrence matches the bills calendar, including end-of-month dates. */
export function billIsDue(
    anchor: string,
    frequency: string,
    from: string,
    to: string,
): boolean {
    const original = new Date(`${anchor}T12:00:00Z`);
    if (!Number.isFinite(original.getTime())) return false;
    const start = new Date(`${from}T12:00:00Z`);
    const end = new Date(`${to}T12:00:00Z`);
    if (frequency === "week" || frequency === "fortnight") {
        const step = 86400000 * (frequency === "week" ? 7 : 14);
        const next =
            original.getTime() +
            Math.max(
                0,
                Math.ceil((start.getTime() - original.getTime()) / step),
            ) *
                step;

        return next <= end.getTime();
    }
    const step =
        frequency === "month"
            ? 1
            : frequency === "quarter"
              ? 3
              : frequency === "year"
                ? 12
                : 0;
    if (!step) return false;
    const elapsed =
        (start.getUTCFullYear() - original.getUTCFullYear()) * 12 +
        start.getUTCMonth() -
        original.getUTCMonth();
    const index = Math.max(0, Math.floor(elapsed / step));
    const monthEnd = new Date(
        Date.UTC(original.getUTCFullYear(), original.getUTCMonth() + 1, 0),
    ).getUTCDate();
    for (let offset = index; offset <= index + 1; offset++) {
        const d = new Date(
            Date.UTC(
                original.getUTCFullYear(),
                original.getUTCMonth() + offset * step,
                1,
                12,
            ),
        );
        const last = new Date(
            Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0),
        ).getUTCDate();
        d.setUTCDate(
            original.getUTCDate() === monthEnd
                ? last
                : Math.min(last, original.getUTCDate()),
        );
        if (d >= start && d <= end) return true;
    }

    return false;
}
