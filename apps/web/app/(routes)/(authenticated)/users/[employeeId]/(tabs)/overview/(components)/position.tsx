import {
    Tooltip,
    TooltipContent,
    TooltipTrigger,
} from "@repo/design-system/components/ui/tooltip";
import { cn } from "@repo/design-system/lib/utils";
import {
    IconChevronsUp,
    IconChevronUp,
    IconCrownFilled,
} from "@tabler/icons-react";

export const Position = ({
    position,
    firstName,
    isManager,
    isVIP,
}: {
    position: string;
    firstName: string;
    isManager: boolean;
    isVIP: boolean;
}) => {
    const ManagerIcon = isVIP
        ? IconCrownFilled
        : isManager
          ? IconChevronsUp
          : IconChevronUp;
    const tooltipContent = isVIP
        ? `${firstName} is a VIP`
        : isManager
          ? `${firstName} is a manager`
          : "";

    return (
        <Tooltip>
            <div className="flex items-center gap-1">
                <TooltipTrigger
                    asChild
                    className={tooltipContent && "cursor-help"}
                >
                    <ManagerIcon
                        stroke={2}
                        className={cn(
                            "h-5 w-5 shrink-0",
                            isVIP && "text-yellow-600",
                        )}
                    />
                </TooltipTrigger>
                <span className="select-text">{position}</span>
                {isManager && <span className="text-gray-500">(Manager)</span>}
            </div>

            {tooltipContent && (
                <TooltipContent>
                    <p>{tooltipContent}</p>
                </TooltipContent>
            )}
        </Tooltip>
    );
};
