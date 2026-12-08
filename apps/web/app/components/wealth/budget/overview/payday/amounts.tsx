import { cn } from "@repo/design-system/lib/utils";
import type { PaydayPlan } from "@repo/shared/budget/allocation-types";
import type { JSX } from "react";
import { money } from "@/lib/wealth/format";

/** Pairs the payment and remaining funds while keeping a shortfall or missing amount visible. */
export const PaydayAmounts = ({
    payday,
    currency,
    paidInto,
}: {
    payday: PaydayPlan;
    currency: string;
    paidInto?: string;
}): JSX.Element => {
    const remaining = payday.unallocated;
    const shortfall = remaining !== null && remaining < 0;

    return (
        <dl className="grid grid-cols-2 divide-x divide-kumo-line px-4 py-0.5">
            <div className="min-w-0 space-y-1 py-1.5 pr-3 pl-1">
                <dt className="truncate text-xs leading-4 wrap-anywhere text-ellipsis text-kumo-subtle">
                    {paidInto ? `Paid into ${paidInto}` : "Income per cycle"}
                </dt>

                <dd className="text-lg font-semibold tabular-nums">
                    {money(payday.income.amount, currency)}
                </dd>
            </div>

            <div className="min-w-0 space-y-1 py-1.5 pr-1 pl-3 text-right">
                <dt className="truncate text-xs leading-4 text-ellipsis text-kumo-subtle">
                    {shortfall ? "Shortfall" : "Left to allocate"}
                </dt>

                <dd
                    className={cn(
                        "text-lg font-semibold tabular-nums",
                        remaining !== null &&
                            (shortfall
                                ? "text-red-700 dark:text-red-300"
                                : "text-emerald-700 dark:text-emerald-300"),
                    )}
                >
                    {remaining === null
                        ? "Needs review"
                        : money(Math.abs(remaining), currency)}
                </dd>
            </div>
        </dl>
    );
};
