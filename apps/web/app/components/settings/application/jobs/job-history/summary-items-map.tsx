import { type JobCountKey, jobCountKeys } from "@repo/database/jobs/types";
import {
    IconAlertCircle,
    IconBrackets,
    IconCheck,
    IconChevronsRight,
    IconClock,
    IconClockShare,
    IconGolf,
    type IconProps,
    IconQuestionMark,
    IconSend,
    IconX,
} from "@tabler/icons-react";
import type React from "react";
import type { JobRun } from "@/lib/jobs/model";

type JobSummaryIconProps = Exclude<
    React.HTMLAttributes<SVGSVGElement> & IconProps,
    "key"
>;

export const colours: Record<JobCountKey, string> = {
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

export const mapJobSummaryItems = (run: JobRun) => {
    return jobCountKeys.flatMap((key: JobCountKey) => {
        const count = run.counts[key];

        return Number.isSafeInteger(count) &&
            count >= 0 &&
            count <= 1_000_000_000
            ? {
                  // biome-ignore lint/correctness/noComponentHookFactories: This is a simple icon factory function
                  Icon: (props: JobSummaryIconProps) => (
                      <Icon jobKey={key} stroke={2} {...props} />
                  ),
                  label: key,
                  count: count.toLocaleString(),
                  colour: colours[key],
              }
            : [];
    });
};

const Icon = ({
    jobKey,
    ...props
}: { jobKey: JobCountKey } & JobSummaryIconProps) =>
    jobKey === "deferred" ? (
        <IconClockShare {...props} />
    ) : jobKey === "skipped" ? (
        <IconChevronsRight {...props} />
    ) : jobKey === "failed" ? (
        <IconX {...props} />
    ) : jobKey === "processed" ? (
        <IconBrackets {...props} />
    ) : jobKey === "succeeded" ? (
        <IconCheck {...props} />
    ) : jobKey === "pending" ? (
        <IconClock {...props} />
    ) : jobKey === "sent" ? (
        <IconSend {...props} />
    ) : jobKey === "uncertain" ? (
        <IconQuestionMark {...props} />
    ) : jobKey === "claimed" ? (
        <IconGolf {...props} />
    ) : (
        <IconAlertCircle {...props} />
    );
