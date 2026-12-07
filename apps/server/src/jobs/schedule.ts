import { JobAccessError } from "@repo/database/jobs/types";
import { CronTime } from "cron";

const MAX_SCHEDULE_LENGTH = 100;
const CRON_FIELD_COUNT = 5;
const MAX_TIMEZONE_LENGTH = 64;

/**
 * Calculate the next occurrence of a five-field cron schedule.
 *
 * @param schedule - The minute-resolution cron expression.
 * @param timezone - The IANA time zone for evaluating the expression.
 * @param after - The database time after which to schedule the next run.
 *
 * @returns The next occurrence, without replaying earlier missed runs.
 *
 * @throws {JobAccessError} If the schedule or time zone is invalid.
 */
export const nextOccurrence = (
    schedule: string,
    timezone: string,
    after: Date,
): Date => {
    try {
        if (
            schedule.length > MAX_SCHEDULE_LENGTH ||
            schedule.trim().split(/\s+/).length !== CRON_FIELD_COUNT ||
            !timezone ||
            timezone.length > MAX_TIMEZONE_LENGTH
        )
            throw new Error("Invalid schedule");

        // Validate the time zone through the same formatter used by settings
        new Intl.DateTimeFormat("en", { timeZone: timezone }).format(after);

        return new CronTime(schedule, timezone)
            .getNextDateFrom(after, timezone)
            .toJSDate();
    } catch {
        throw new JobAccessError("Check the five-field schedule and timezone");
    }
};
