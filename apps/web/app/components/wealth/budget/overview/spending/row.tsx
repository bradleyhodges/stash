import { transactionQueryParams } from "@repo/database/transactions/filters";
import { cn } from "@repo/design-system/lib/utils";
import { IconChevronRight, IconTag } from "@tabler/icons-react";
import Link from "next/link";
import type { ComponentProps, JSX, ReactNode } from "react";
import { money, percent } from "@/lib/wealth/format";
import styles from "../../../accounts/row.module.css";
import type { CategorySpending } from "./categories";
import type { SpendingProps } from "./index";

/** Keeps the same values and transaction link when the table stacks on narrow screens. */
export const SpendingRow = ({
    row,
    currency,
    range,
    icon,
}: {
    row: CategorySpending;
    currency: string;
    range: SpendingProps["range"];
    icon?: ReactNode;
}): JSX.Element => {
    const overspent = (row.remaining ?? 0) < 0;
    const href = `/transactions?${transactionQueryParams({
        ...range,
        categories: [row.name],
        direction: "expense",
    })}`;

    return (
        <div className="relative border-b border-b-kumo-line/60 py-1 last:border-0">
            <Link
                href={href}
                prefetch={false}
                aria-label={`View ${row.name} transactions`}
                className={cn(
                    "group text-body relative isolate grid min-h-(--row-h,3rem) scroll-mt-6 grid-cols-(--cols) items-center gap-2 rounded-xl px-4 py-2.25 text-base transition-all hover:bg-primary/5 xl:gap-6",
                    styles.row,
                )}
            >
                <SpendingCell className="flex min-w-0 flex-row justify-start gap-3 font-medium">
                    <span
                        aria-hidden="true"
                        className="inline-flex size-4 shrink-0 items-center justify-center text-kumo-subtle [&>svg]:size-4"
                    >
                        {icon ?? <IconTag />}
                    </span>

                    <span className="wrap-anywhere">{row.name}</span>
                </SpendingCell>

                <SpendingCell
                    className={cn(
                        "justify-end text-right font-flex text-kumo-subtle",

                        row.budget === null ||
                            (row?.budget === 0 && "text-gray-300"),
                    )}
                >
                    {money(row.budget, currency)}
                </SpendingCell>

                <SpendingCell
                    className={cn(
                        "justify-end text-right font-flex",
                        row.spent === null ||
                            (row?.spent === 0 && "text-gray-300"),
                    )}
                >
                    {row.spent === null ? (
                        <UnavailableAmount />
                    ) : (
                        money(row.spent, currency)
                    )}
                </SpendingCell>

                <SpendingCell>
                    {row.used === null ? (
                        row.spent === null ? (
                            <UnavailableAmount />
                        ) : (
                            <span className="text-xs text-gray-300">
                                No budget
                            </span>
                        )
                    ) : (
                        <div className="flex items-center gap-2 @min-[35rem]/spending:w-28 @min-[41rem]/spending:w-36">
                            <span
                                aria-hidden="true"
                                className="h-1.5 flex-1 overflow-hidden rounded-full bg-kumo-line"
                            >
                                <span
                                    className={cn(
                                        "block h-full rounded-full",
                                        overspent
                                            ? "bg-red-600 dark:bg-red-400"
                                            : "bg-primary dark:bg-blue-400",
                                    )}
                                    style={{
                                        width: `${Math.min(100, row.used)}%`,
                                    }}
                                />
                            </span>

                            <span className="min-w-9 text-left text-xs text-kumo-subtle">
                                {percent(row.used, 0)}
                            </span>
                        </div>
                    )}
                </SpendingCell>

                <SpendingCell
                    className={cn(
                        "justify-end text-right text-kumo-subtle",
                        overspent
                            ? "font-medium text-red-700 dark:text-red-300"
                            : "font-flex",
                    )}
                >
                    {row.remaining === null ? (
                        <UnavailableAmount />
                    ) : (
                        money(row.remaining, currency)
                    )}
                </SpendingCell>

                <SpendingCell className="w-4 justify-end">
                    <IconChevronRight
                        aria-hidden="true"
                        className="size-4 text-kumo-subtle/40 transition-all group-hover:text-primary"
                    />
                </SpendingCell>
            </Link>
        </div>
    );
};

const SpendingCell = ({
    children,
    className,
    ...props
}: {
    children: ReactNode;
    className?: string;
} & ComponentProps<"div">) => (
    <div
        role="cell"
        {...props}
        className={cn(
            "flex items-center truncate text-base text-ellipsis",
            className,
        )}
    >
        {children}
    </div>
);

const UnavailableAmount = (): JSX.Element => (
    <span className="text-kumo-subtle">
        <span aria-hidden="true">—</span>

        <span className="sr-only">Not available</span>
    </span>
);
