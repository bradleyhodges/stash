/** Parse calendar dates without UTC conversions or rolling impossible dates forward. */
export const calendarDate = (value: string): Date | undefined => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return;
    const [year, month, day] = value.split("-").map(Number);
    const date = new Date(year, month - 1, day, 12);
    if (
        year < 1000 ||
        date.getFullYear() !== year ||
        date.getMonth() !== month - 1 ||
        date.getDate() !== day
    )
        return;

    return date;
};

export const isoDate = (date: Date): string => {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
};

/**
 * Converts a real day-first date to the ISO form used by the editor.
 *
 * @param value - The entered DD/MM/YYYY date.
 *
 * @returns The ISO calendar date, or an empty string for an invalid value.
 */
export const dateFromDisplay = (value: string): string => {
    if (!/^\d{2}\/\d{2}\/\d{4}$/.test(value)) return "";
    const [day, month, year] = value.split("/");

    // Check the resulting calendar date so impossible dates cannot roll into the next month
    const iso = `${year}-${month}-${day}`;

    return calendarDate(iso) ? iso : "";
};

export const displayDate = (value: string): string =>
    calendarDate(value) ? value.split("-").reverse().join("/") : "";
