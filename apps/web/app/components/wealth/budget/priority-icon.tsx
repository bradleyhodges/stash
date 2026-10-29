import type { BudgetPriority } from "@repo/database/budget/editor-types";
import {
    IconAlertOctagon,
    IconFlag,
    IconSunglasses,
    IconTilde,
} from "@tabler/icons-react";

const icons = {
    essential: IconAlertOctagon,
    important: IconFlag,
    optional: IconSunglasses,
    flexible: IconTilde,
};

export function BudgetPriorityIcon({
    priority,
    className = "size-4",
}: {
    priority?: BudgetPriority;
    className?: string;
}) {
    const Icon = icons[priority ?? "flexible"];

    return <Icon aria-hidden="true" className={className} />;
}
