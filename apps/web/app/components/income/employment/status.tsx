import { Badge } from "@repo/design-system/components/ui/badge";
import { cn } from "@repo/design-system/lib/utils";
import type { ReactElement } from "react";
import type { EmploymentStatus } from "@/lib/income/types";
import { employmentStatusMap } from "./status-map";

export { employmentStatusMap } from "./status-map";

export const EmploymentStatusBadge = ({
    status,
}: {
    status: EmploymentStatus;
}): ReactElement => {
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
