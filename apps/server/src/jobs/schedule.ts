import { JobAccessError } from "@repo/database/jobs/types";
import { CronTime } from "cron";

/** Five-field cron only; calculate from database time to coalesce downtime without replay. */
export function nextOccurrence(
    schedule: string,
    timezone: string,
    after: Date,
): Date {
    try {
        if (
            schedule.length > 100 ||
            schedule.trim().split(/\s+/).length !== 5 ||
            !timezone ||
            timezone.length > 64
        )
            throw new Error("Invalid schedule");
        // Intl rejects numeric offsets and validates the same IANA zones shown by settings.
        new Intl.DateTimeFormat("en", { timeZone: timezone }).format(after);

        return new CronTime(schedule, timezone)
            .getNextDateFrom(after, timezone)
            .toJSDate();
    } catch {
        throw new JobAccessError("Check the five-field schedule and timezone");
    }
}
