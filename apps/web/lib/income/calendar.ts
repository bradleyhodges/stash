const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;

/** Preferences use ISO weekday order (Monday = 0), unlike JavaScript Date.getDay(). */
export function calendarWeek(startOfWeek: number, javascriptDay: number) {
    if (
        !Number.isInteger(startOfWeek) ||
        startOfWeek < 0 ||
        startOfWeek > 6 ||
        !Number.isInteger(javascriptDay) ||
        javascriptDay < 0 ||
        javascriptDay > 6
    )
        throw new Error("Invalid weekday");

    return {
        labels: [
            ...weekdays.slice(startOfWeek),
            ...weekdays.slice(0, startOfWeek),
        ],
        leadingDays: (javascriptDay + 6 - startOfWeek + 7) % 7,
    };
}
