import { ConsumerError } from "./model.ts";

/** Postgres returns timestamp text; Redbark requires a calendar date or RFC 3339. */
export function providerDate(value: string): string {
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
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
}
