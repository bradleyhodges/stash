import { Badge } from "@repo/design-system/components/ui/badge";
import {
    IconBeach,
    IconCheck,
    IconCircleDashedX,
    IconClock,
    IconHelpHexagon,
} from "@tabler/icons-react";
import type { Employee } from "@/app/utils/getEmployeeFromId";

export const EmploymentStatus = ({ employee }: { employee: Employee }) => {
    const hasStarted = employee.StartDate
        ? new Date(employee.StartDate) < new Date()
        : false;
    const hasSeparated = employee.TerminationDate
        ? new Date(employee.TerminationDate) < new Date()
        : false;
    const isEmployed = employee.IsEmployed;
    const isOnExtendedLeave = employee.IsOnExtendedLeave;

    // Handle pending start
    if (!hasStarted && !hasSeparated) {
        return (
            <Badge className="border-blue-800/10 bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300">
                <IconClock data-icon="inline-start" stroke={2} />
                Pending Start
            </Badge>
        );
    }
    // Handle terminated
    else if (hasSeparated) {
        return (
            <Badge
                // className="bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300"
                variant="destructive"
            >
                <IconCircleDashedX data-icon="inline-start" stroke={2} />
                Separated
            </Badge>
        );
    }
    // Handle long leave
    else if (isOnExtendedLeave) {
        return (
            <Badge className="border-purple-800/10 bg-purple-50 text-purple-700 dark:bg-purple-950 dark:text-purple-300">
                <IconBeach data-icon="inline-start" stroke={2} />
                Extended Leave
            </Badge>
        );
    }
    // Handle employed
    else if (isEmployed && hasStarted && !hasSeparated) {
        return (
            <Badge className="border-green-800/10 bg-green-50 text-green-700 dark:bg-green-950 dark:text-green-300">
                <IconCheck data-icon="inline-start" stroke={2} />
                Employed{" "}
                {employee.EmploymentBasis &&
                    ` – ${employee.EmploymentBasis?.toLowerCase()}`}
            </Badge>
        );
    } else {
        return (
            <Badge variant="outline">
                <IconHelpHexagon data-icon="inline-start" stroke={2} />
                Unknown
            </Badge>
        );
    }
};
