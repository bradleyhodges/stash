import { defaultBudgetCategory } from "@repo/database/budget/categories";
import { cn } from "@repo/design-system/lib/utils";
import type { RoutedEntry } from "@repo/shared/budget/allocation-types";
import {
    IconCreditCard,
    IconHome,
    IconTie,
    IconWallet,
} from "@tabler/icons-react";
import type { ReactNode } from "react";

/** Linked source groups still have an identity when no transaction category is assigned. */
export const BudgetCategoryIcon = ({
    category,
    entries,
    configured,
    className,
    income = false,
    style,
}: {
    category: string;
    entries: RoutedEntry[];
    configured?: { icon: ReactNode; color: string | null };
    className?: string;
    income?: boolean;
    style?: React.CSSProperties;
}): ReactNode => {
    if (configured) return configured.icon;
    const source = entries.find(
        (entry) =>
            entry.source !== "budget" &&
            defaultBudgetCategory(entry.source) === category,
    )?.source;

    const Icon = income
        ? IconWallet
        : source === "liability"
          ? IconCreditCard
          : source === "rental"
            ? IconHome
            : source === "employment"
              ? IconTie
              : null;

    return Icon ? (
        <Icon
            aria-hidden="true"
            focusable="false"
            stroke={2}
            className={cn("size-4.5 shrink-0 opacity-70", className)}
            style={style}
        />
    ) : null;
};
