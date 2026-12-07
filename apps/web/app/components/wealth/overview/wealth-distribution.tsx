"use client";

import { cn } from "@repo/design-system/lib/utils";
import type { JSX } from "react";
import { useState } from "react";
import { money, percent } from "@/lib/wealth/format";
import type { BalanceSheet, OwnKey, SheetPart } from "@/lib/wealth/overview";

const FILL_COLOURS = [
    "bg-primary-500",
    "bg-primary-200",
    "bg-primary-100",
    "bg-primary-100/50",
    "bg-primary-100/50",
    "bg-primary-100/50",
    "bg-primary-100/50",
    "bg-primary-100/50",
    "bg-primary-100/50",
    "bg-primary-100/50",
];

/** The number of pills that make up a full-width bar. */
const SEGMENT_COUNT = 40;

/**
 * Compares owned and owed values on a shared scale and links the asset breakdown with its
 * legend.
 *
 * @param props - The balance sheet and reporting currency.
 */
export const WealthDistribution = ({
    sheet,
    currency,
}: {
    sheet: BalanceSheet;
    currency: string;
}): JSX.Element => {
    const [hoveredPart, setHoveredPart] = useState<OwnKey | null>(null);

    // Give the longer bar the same meaning on both sides by sharing the maximum total
    const scale = Math.max(sheet.ownTotal, sheet.oweTotal);

    // The legend and bar share one display order without reordering the source balance sheet.
    const ownParts = [...sheet.own].sort((a, b) => b.amount - a.amount);

    return (
        <section className="rounded-xl border-2 border-accent bg-accent">
            <div className="flex flex-row items-center justify-between gap-2 px-5 py-2.5">
                <h2 className="text-[15px]! font-bold">Wealth distribution</h2>

                <p className="text-[15px]! font-normal">
                    {money(sheet.ownTotal, currency, true)}
                </p>
            </div>

            <div className="rounded-xl bg-white p-5">
                <div className="w-full py-1">
                    {sheet.own.length ? (
                        <SegmentedBar
                            label="What you own"
                            hoveredPart={hoveredPart}
                            onMouseEnter={(part) => setHoveredPart(part)}
                            onMouseLeave={(part) =>
                                setHoveredPart((current) =>
                                    current === part ? null : current,
                                )
                            }
                            parts={ownParts}
                            total={sheet.ownTotal}
                            scale={scale}
                            currency={currency}
                        />
                    ) : (
                        <p className="text-sm text-kumo-subtle">
                            No assets recorded yet
                        </p>
                    )}
                </div>

                {sheet.own.length > 0 && (
                    <dl className="mt-2 flex flex-col gap-2 px-2">
                        {ownParts.map((part, index) => (
                            <div
                                key={part.key}
                                className={cn(
                                    "flex min-w-0 flex-row items-center justify-between transition-all",
                                    hoveredPart &&
                                        hoveredPart !== part.key &&
                                        "opacity-30",
                                )}
                            >
                                <dt className="flex items-center gap-2 text-sm text-kumo-subtle">
                                    <span
                                        aria-hidden="true"
                                        className={cn(
                                            "size-2.5 shrink-0 rounded-sm",
                                            FILL_COLOURS[index],
                                            hoveredPart
                                                ? hoveredPart !== part.key
                                                    ? "bg-primary-200"
                                                    : "bg-primary"
                                                : FILL_COLOURS[index],
                                        )}
                                    />

                                    {part.label}
                                </dt>

                                <dd className="mt-0.5 flex flex-row items-center gap-2 pl-4.5 text-sm">
                                    <span className="font-medium tabular-nums">
                                        {money(part.amount, currency, true)}
                                    </span>{" "}
                                    <span className="w-10 shrink-0 text-right text-kumo-subtle tabular-nums">
                                        {share(part.amount, sheet.ownTotal)}
                                    </span>
                                </dd>
                            </div>
                        ))}
                    </dl>
                )}
            </div>
        </section>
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
 * Splits a fixed number of segments between parts in proportion to their amounts.
 *
 * Every non-zero part receives at least one segment so that small holdings stay
 * visible, and the counts always sum to exactly `count` (largest-remainder
 * rounding), so the bar never shows unfilled gaps or overflows.
 *
 * @param amounts - The amount of each part, in display order.
 * @param count - The number of segments to distribute.
 * @returns The number of segments for each part, aligned with `amounts`.
 */
const allocateSegments = (amounts: number[], count: number): number[] => {
    const total = amounts.reduce((sum, amount) => sum + amount, 0);

    // Without a positive total there is nothing to proportion.
    if (total <= 0) return amounts.map(() => 0);

    // Start from each part's exact share, rounded down but never below one.
    const exact = amounts.map((amount) => (amount / total) * count);
    const sizes = exact.map((value, index) =>
        amounts[index] > 0 ? Math.max(1, Math.floor(value)) : 0,
    );

    let allocated = sizes.reduce((sum, size) => sum + size, 0);

    // Hand out the remaining segments to the parts furthest below their exact share.
    while (allocated < count) {
        let target = 0;

        for (let index = 1; index < sizes.length; index++)
            if (exact[index] - sizes[index] > exact[target] - sizes[target])
                target = index;

        sizes[target] += 1;
        allocated += 1;
    }

    // Reclaim any excess, caused by minimum widths, from the parts furthest above their share.
    while (allocated > count) {
        let target = -1;

        for (let index = 0; index < sizes.length; index++) {
            if (sizes[index] <= 1) continue;

            if (
                target === -1 ||
                sizes[index] - exact[index] > sizes[target] - exact[target]
            )
                target = index;
        }

        // Every part is already at its minimum, so the bar cannot shrink further.
        if (target === -1) break;

        sizes[target] -= 1;
        allocated -= 1;
    }

    return sizes;
};

/**
 * Draws one side of the balance sheet as a thin segmented bar.
 *
 * Both bars share one scale, so the owed bar's length reads directly against
 * what is owned. Each segment keeps a minimum width so that a small but real
 * holding is still visible; exact figures are always in the legend.
 *
 * While a part is hovered, every segment belonging to another part fades to
 * 10% opacity so the hovered part stands out.
 *
 * @param props.label - The bar's accessible name.
 * @param props.hoveredPart - The key of the part currently hovered, if any.
 * @param props.onMouseEnter - Called with the part key when a segment is entered.
 * @param props.onMouseLeave - Called with the part key when a segment is left.
 * @param props.parts - The non-zero parts in display order.
 * @param props.total - The sum of the parts.
 * @param props.scale - The larger of the two sides, used as full width.
 * @param props.currency - The reporting currency.
 */
const SegmentedBar = <K extends string>({
    label,
    hoveredPart,
    onMouseEnter,
    onMouseLeave,
    parts,
    total,
    scale,
    currency,
}: {
    label: string;
    hoveredPart: K | null;
    onMouseEnter: (part: K) => void;
    onMouseLeave: (part: K) => void;
    parts: SheetPart<K>[];
    total: number;
    scale: number;
    currency: string;
}) => {
    // Describe every part in the accessible name, since the bar itself is visual.
    const description = parts
        .map(
            (part) =>
                `${part.label} ${money(part.amount, currency, true)} (${share(part.amount, total)})`,
        )
        .join(", ");

    // Divide the bar's segments between the parts.
    const sizes = allocateSegments(
        parts.map((part) => part.amount),
        SEGMENT_COUNT,
    );

    // Order the parts by segment count, largest first, then expand each into
    // one entry per segment that remembers which part it belongs to.
    const segments = parts
        .map((part, index) => ({
            key: part.key,
            colour: FILL_COLOURS[index],
            size: sizes[index],
        }))
        .sort((a, b) => b.size - a.size)
        .flatMap(({ key, colour, size }) =>
            Array.from({ length: size }, () => ({ key, colour })),
        );

    return (
        <div
            role="img"
            aria-label={`${label}: ${description}`}
            className="flex h-18 cursor-pointer gap-0"
            style={{ width: `${scale > 0 ? (total / scale) * 100 : 0}%` }}
        >
            {segments.map((segment, index) => (
                // biome-ignore lint/a11y/noStaticElementInteractions: This is a visual element
                <span
                    // Segments are positional and never reorder independently.
                    // biome-ignore lint/suspicious/noArrayIndexKey: see above
                    key={index}
                    className={cn(
                        "relative mx-px min-w-1 flex-1 rounded-full transition-opacity after:absolute after:-left-px after:h-full after:w-[calc(100%+2px)] after:content-['']",
                        segment.colour,
                        hoveredPart !== null &&
                            (hoveredPart !== segment.key
                                ? "bg-primary-200"
                                : "bg-primary"),
                    )}
                    data-group={segment.key}
                    onMouseEnter={() => onMouseEnter(segment.key)}
                    onMouseLeave={() => onMouseLeave(segment.key)}
                    onFocus={() => onMouseEnter(segment.key)}
                    onBlur={() => onMouseLeave(segment.key)}
                />
            ))}
        </div>
    );
};
