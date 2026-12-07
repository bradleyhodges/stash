import { ConsumerError } from "./model.ts";

/**
 * Normalize PostgreSQL timestamp text for Redbark history filters.
 *
 * @param value - A calendar date, RFC 3339 timestamp or PostgreSQL timestamp.
 *
 * @returns The calendar date or timestamp accepted by the provider.
 *
 * @throws {ConsumerError} If the value cannot be used as a history boundary.
 */
export const providerDate = (value: string): string => {
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;

    // Preserve already-valid timestamps before attempting PostgreSQL normalization
    if (
        /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/.test(
            value,
        ) &&
        Number.isFinite(Date.parse(value))
    )
        return value;
    if (
        !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(\.\d+)?[+-]\d{2}(:\d{2})?$/.test(
            value,
        )
    )
        throw new ConsumerError("invalid_history_date");

    const timestamp = Date.parse(
        value.replace(" ", "T").replace(/([+-]\d{2})$/, "$1:00"),
    );
    if (!Number.isFinite(timestamp))
        throw new ConsumerError("invalid_history_date");

    return new Date(timestamp).toISOString();
};
