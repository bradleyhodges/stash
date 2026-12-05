import { type JobCountKey, jobCountKeys } from "@repo/database/jobs/types";
import {
    IconBrackets,
    IconCheck,
    IconChevronsRight,
    IconClock,
    IconClockShare,
    IconGolf,
    IconQuestionMark,
    IconSend,
    IconX,
    type TablerIcon,
} from "@tabler/icons-react";
import type { JobRun } from "@/lib/jobs/model";

const JOB_COUNT_ICONS: Record<JobCountKey, TablerIcon> = {
    deferred: IconClockShare,
    skipped: IconChevronsRight,
    failed: IconX,
    processed: IconBrackets,
    succeeded: IconCheck,
    pending: IconClock,
    sent: IconSend,
    uncertain: IconQuestionMark,
    claimed: IconGolf,
};

const JOB_COUNT_COLOURS: Record<JobCountKey, string> = {
    deferred: "text-yellow-600",
    skipped: "text-gray-600",
    failed: "text-red-600",
    processed: "text-gray-500",
    succeeded: "text-green-600",
    pending: "text-gray-600",
    sent: "text-blue-600",
    uncertain: "text-orange-600",
    claimed: "text-green-600",
};

type JobSummaryItem = {
    Icon: TablerIcon;
    label: JobCountKey;
    count: string;
    colour: string;
};

/**
 * Maps valid job counters to labels and icons in the shared counter order.
 *
 * @param run - The run whose counters will appear in the history row.
 *
 * @returns The display items for counters that are present and within bounds.
 */
export const mapJobSummaryItems = (run: JobRun): JobSummaryItem[] =>
    jobCountKeys.flatMap((key: JobCountKey) => {
        const count = run.counts[key];

        // Drop missing or implausible counts before formatting the summary
        if (!Number.isSafeInteger(count) || count < 0 || count > 1_000_000_000)
            return [];

        return {
            Icon: JOB_COUNT_ICONS[key],
            label: key,
            count: count.toLocaleString(),
            colour: JOB_COUNT_COLOURS[key],
        };
    });
