import { type JobCountKey, jobCountKeys } from "@repo/database/jobs/types";
import type { JobRun } from "./index";

const COUNT_FORMATTER = new Intl.NumberFormat();
const MAX_JOB_COUNT = 1_000_000_000;
const DEFAULT_SEPARATOR = " · ";

/**
 * An individual validated job counter.
 */
export type JobCount = {
    readonly key: JobCountKey;
    readonly count: number;
};

/**
 * A collection of validated job counters.
 */
export type JobCounts = JobCount[];
export type RawJobCounts = readonly JobCount[];

type Run = Readonly<JobRun>;

/**
 * Returns the valid counters associated with a job run.
 *
 * @param run - The job run to retrieve counters from.
 * @param flatten - Format each counter as a human-readable string.
 * @param join - Join formatted counters using the supplied separator,
 *               or the default separator when true. Overrides flatten when enabled.
 *
 * @returns Raw counters, formatted counters, or a joined string.
 */
export function jobCounts(run: Run, flatten?: true, join?: true): string;
export function jobCounts(run: Run, flatten: false, join: false): RawJobCounts;
export function jobCounts(run: Run, flatten: true, join?: false): string[];
export function jobCounts(
    run: Run,
    flatten: boolean | undefined,
    join: string | true,
): string;
export function jobCounts(
    run: Run,
    flatten?: boolean,
    join?: false,
): JobCounts | string[];
export function jobCounts(
    run: Run,
    flatten?: boolean,
    join?: string | boolean,
): JobCounts | string[] | string;

export function jobCounts(
    run: Run,
    flatten: boolean = true,
    join: string | boolean = true,
): JobCounts | RawJobCounts | string[] | string {
    const raw: JobCounts = [];
    const formatted: string[] = [];
    const format = flatten || join !== false;

    // Keep only the published counters within the persisted numeric range
    for (const key of jobCountKeys) {
        const count = run.counts[key];

        if (!Number.isSafeInteger(count) || count < 0 || count > MAX_JOB_COUNT)
            continue;

        if (format) {
            formatted.push(`${COUNT_FORMATTER.format(count)} ${key}`);
        } else {
            raw.push({ key, count });
        }
    }

    if (join !== false)
        return formatted.join(join === true ? DEFAULT_SEPARATOR : join);

    return flatten ? formatted : raw;
}
