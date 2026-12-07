import type { BudgetPriority } from "@repo/shared/budget/editor-types";
import {
    IconAlertOctagon,
    IconFlag,
    IconSunglasses,
    IconTilde,
} from "@tabler/icons-react";
import type { JSX } from "react";

const PRIORITY_ICONS = {
    essential: IconAlertOctagon,
    important: IconFlag,
    optional: IconSunglasses,
    flexible: IconTilde,
};

export const BudgetPriorityIcon = ({
    priority,
    className = "size-4",
}: {
    priority?: BudgetPriority;
    className?: string;
}): JSX.Element => {
    const Icon = PRIORITY_ICONS[priority ?? "flexible"];

    return <Icon aria-hidden="true" className={className} />;
};
