import { Badge } from "@repo/design-system/components/ui/badge";
import { cn } from "@repo/design-system/lib/utils";
import {
    IconBeach,
    IconBriefcase2,
    IconCheck,
    IconClock,
    IconGavel,
    IconQuestionMark,
} from "@tabler/icons-react";
import type { EmploymentStatus } from "@/lib/income/types";

export const employmentStatusMap: Record<
    EmploymentStatus,
    {
        className?: string;
        label: string;
        icon: React.ElementType;
        iconColour: string;
        variant?:
            | "default"
            | "secondary"
            | "destructive"
            | "outline"
            | "ghost"
            | "link";
    }
> = {
    employed: {
        className:
            "bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300",
        iconColour: "text-blue-700 dark:text-blue-300",
        label: "Employed",
        icon: IconCheck,
    },
    waiting_start: {
        className:
            "bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300",
        iconColour: "text-amber-700 dark:text-amber-300",
        label: "Waiting start",
        icon: IconClock,
    },
    resigned: {
        iconColour: "text-red-700 dark:text-red-300",
        label: "Resigned",
        icon: IconBriefcase2,
        variant: "secondary",
    },
    terminated: {
        iconColour: "text-red-700 dark:text-red-300",
        label: "Terminated",
        icon: IconGavel,
        variant: "secondary",
    },
    long_leave: {
        className:
            "bg-purple-50 text-purple-700 dark:bg-purple-950 dark:text-purple-300",
        iconColour: "text-purple-700 dark:text-purple-300",
        label: "Long leave",
        icon: IconBeach,
    },
    other: {
        iconColour: "text-gray-700 dark:text-gray-300",
        label: "Other",
        icon: IconQuestionMark,
        variant: "outline",
    },
};

export const EmploymentStatusBadge = ({
    status,
}: {
    status: EmploymentStatus;
}) => {
    const map = employmentStatusMap[status];
    const Icon = map?.icon;

    return (
        <Badge
            className={cn("flex flex-row items-center gap-1", map?.className)}
            variant={map?.variant}
        >
            <Icon stroke={2} className="size-3" />
            {map?.label}
        </Badge>
    );
};
