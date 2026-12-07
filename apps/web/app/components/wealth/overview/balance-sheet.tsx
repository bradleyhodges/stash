import { cn } from "@repo/design-system/lib/utils";
import type { JSX } from "react";
import { money, percent } from "@/lib/wealth/format";
import type { BalanceSheet, SheetPart } from "@/lib/wealth/overview";
import { OWE_FILL, OWN_FILLS } from "./palette";

/**
 * Shows what is owned and owed on one shared scale, with a full legend.
 *
 * This is the overview's literal picture of net worth: the gap between the
 * two bars is what remains after debts.
 *
 * @param props.sheet - The categorised balance sheet.
 * @param props.currency - The reporting currency.
 */
export const BalanceSheetBars = ({
    sheet,
    currency,
}: {
    sheet: BalanceSheet;
    currency: string;
}): JSX.Element => {
    const scale = Math.max(sheet.ownTotal, sheet.oweTotal);

    return (
        <div className="space-y-5 border-t border-kumo-line pt-5">
            <div className="grid gap-x-5 gap-y-4 sm:grid-cols-[10rem_minmax(0,1fr)] sm:items-center">
                <div>
                    <p className="text-sm text-kumo-subtle">What you own</p>

                    <p className="mt-0.5 text-lg font-semibold">
                        {money(sheet.ownTotal, currency, true)}
                    </p>
                </div>

                {sheet.own.length ? (
                    <SegmentedBar
                        label="What you own"
                        parts={sheet.own}
                        total={sheet.ownTotal}
                        scale={scale}
                        fill={(key) => OWN_FILLS[key]}
                        currency={currency}
                    />
                ) : (
                    <p className="text-sm text-kumo-subtle">
                        No assets recorded yet
                    </p>
                )}

                <div>
                    <p className="text-sm text-kumo-subtle">What you owe</p>

                    <p className="mt-0.5 text-lg font-semibold">
                        {money(sheet.oweTotal, currency, true)}
                    </p>
                </div>

                {sheet.owe.length ? (
                    <div className="space-y-2">
                        <SegmentedBar
                            label="What you owe"
                            parts={sheet.owe}
                            total={sheet.oweTotal}
                            scale={scale}
                            fill={() => OWE_FILL}
                            currency={currency}
                        />

                        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-kumo-subtle">
                            {sheet.owe.map((part) => (
                                <li key={part.key}>
                                    {part.label}{" "}
                                    <span className="font-medium text-foreground tabular-nums">
                                        {money(part.amount, currency, true)}
                                    </span>
                                </li>
                            ))}
                        </ul>
                    </div>
                ) : (
                    <p className="text-sm text-kumo-subtle">
                        No debts recorded
                    </p>
                )}
            </div>

            {sheet.own.length > 0 && (
                <dl className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3">
                    {sheet.own.map((part) => (
                        <div key={part.key} className="min-w-0">
                            <dt className="flex items-center gap-2 text-sm text-kumo-subtle">
                                <span
                                    aria-hidden="true"
                                    className={cn(
                                        "size-2.5 shrink-0 rounded-sm",
                                        OWN_FILLS[part.key],
                                    )}
                                />

                                {part.label}
                            </dt>

                            <dd className="mt-0.5 pl-4.5 text-sm">
                                <span className="font-medium tabular-nums">
                                    {money(part.amount, currency, true)}
                                </span>{" "}
                                <span className="text-kumo-subtle tabular-nums">
                                    {share(part.amount, sheet.ownTotal)}
                                </span>
                            </dd>
                        </div>
                    ))}
                </dl>
            )}
        </div>
    );
};

/**
 * Formats a part's share of its whole, keeping very small shares visible.
 *
 * @param amount - The part's amount.
 * @param total - The whole it belongs to.
 * @returns A percentage label such as "12%" or "<1%".
 */
const share = (amount: number, total: number): string => {
    const value = total > 0 ? (amount / total) * 100 : 0;

    return value > 0 && value < 1 ? "<1%" : percent(value, 0);
};

/**
 * Draws one side of the balance sheet as a thin segmented bar.
 *
 * Both bars share one scale, so the owed bar's length reads directly against
 * what is owned. Each segment keeps a minimum width so that a small but real
 * holding is still visible; exact figures are always in the legend.
 *
 * @param props.label - The bar's accessible name.
 * @param props.parts - The non-zero parts in display order.
 * @param props.total - The sum of the parts.
 * @param props.scale - The larger of the two sides, used as full width.
 * @param props.fill - Resolves the fill class for a part.
 * @param props.currency - The reporting currency.
 */
const SegmentedBar = <K extends string>({
    label,
    parts,
    total,
    scale,
    fill,
    currency,
}: {
    label: string;
    parts: SheetPart<K>[];
    total: number;
    scale: number;
    fill: (key: K) => string;
    currency: string;
}) => {
    // Describe every part in the accessible name, since the bar itself is visual.
    const description = parts
        .map(
            (part) =>
                `${part.label} ${money(part.amount, currency, true)} (${share(part.amount, total)})`,
        )
        .join(", ");

    return (
        <div
            role="img"
            aria-label={`${label}: ${description}`}
            className="flex h-2.5 gap-0.5"
            style={{ width: `${scale > 0 ? (total / scale) * 100 : 0}%` }}
        >
            {parts.map((part) => (
                <span
                    key={part.key}
                    title={`${part.label}: ${money(part.amount, currency, true)}`}
                    className={cn("min-w-1 rounded-full", fill(part.key))}
                    style={{ flexGrow: part.amount, flexBasis: 0 }}
                />
            ))}
        </div>
    );
};
