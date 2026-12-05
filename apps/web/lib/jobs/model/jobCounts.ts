import { type JobCountKey, jobCountKeys } from "@repo/database/jobs/types";
import type { JobRun } from "./index";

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

// We'll use this to format the counts to a human-readable string.
const countFormatter = new Intl.NumberFormat();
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
// biome-ignore-start format: keep function overloads on single lines as these are just for type coercion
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
// biome-ignore-end format: end overload block

export function jobCounts(
    run: Run,
    flatten = true,
    join: string | boolean = true,
): JobCounts | RawJobCounts | string[] | string {
    const raw: JobCounts = [];
    const formatted: string[] = [];
    const format = flatten || join !== false;

    for (const key of jobCountKeys) {
        const count = run.counts[key];

        if (
            !Number.isSafeInteger(count) ||
            count < 0 ||
            count > 1_000_000_000
        ) {
            continue;
        }

        if (format) {
            formatted.push(`${countFormatter.format(count)} ${key}`);
        } else {
            raw.push({ key, count });
        }
    }

    if (join !== false) {
        return formatted.join(join === true ? " · " : join);
    }

    return flatten ? formatted : raw;
}
