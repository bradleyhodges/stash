import { addFlowDays } from "@repo/database/transactions/cash-flow";

const WEEKDAY_FORMATTER = new Intl.DateTimeFormat("en-AU", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
});

/**
 * Names a civil date relative to today, such as "Today" or "Thu 5 Nov".
 *
 * @param date - The civil date to name.
 * @param today - Today's civil date.
 * @returns A sentence-case label for headings.
 */
export const relativeDay = (date: string, today: string): string => {
    if (date === today) return "Today";

    if (date === addFlowDays(today, 1)) return "Tomorrow";

    return WEEKDAY_FORMATTER.format(new Date(`${date}T00:00:00Z`));
};

/**
 * Names a civil date for use mid-sentence, such as "tomorrow" or "on Thu 5 Nov".
 *
 * @param date - The civil date to name.
 * @param today - Today's civil date.
 * @returns A lower-case phrase that reads naturally after a noun.
 */
export const relativePhrase = (date: string, today: string): string => {
    const label = relativeDay(date, today);

    return label === "Today" || label === "Tomorrow"
        ? label.toLocaleLowerCase("en-AU")
        : `on ${label}`;
};
