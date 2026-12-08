import { cn } from "@repo/design-system/lib/utils";
import type { TransferDestination } from "@repo/shared/budget/allocation-types";
import { IconChevronRight } from "@tabler/icons-react";
import type { JSX } from "react";
import { money } from "@/lib/wealth/format";
import { TextLink } from "../../../shared/text-link";
import { TONE_STYLES } from "../../../shared/visual-tones";

/** Labels each destination by its relationship to the account used for the preview. */
export const PaydayDestination = ({
    destination,
    receivingId,
    currency,
}: {
    destination: TransferDestination;
    receivingId?: string;
    currency: string;
}): JSX.Element => {
    const unassigned = !destination.accountId;
    const keepHere = !unassigned && destination.accountId === receivingId;
    const tone = unassigned ? "amber" : keepHere ? "green" : "blue";
    const action = unassigned
        ? "Assign account"
        : keepHere
          ? "Keep here"
          : "Transfer";

    return (
        <li>
            <details className="group/destination">
                <summary className="grid min-h-9 cursor-pointer list-none grid-cols-[minmax(0,1fr)_auto_minmax(4rem,auto)] items-center gap-2 rounded-sm py-1 text-sm hover:bg-kumo-tint/60 pointer-coarse:min-h-11 [&::-webkit-details-marker]:hidden">
                    <span className="flex min-w-0 items-center gap-1.5">
                        <IconChevronRight
                            aria-hidden="true"
                            className="size-3.5 shrink-0 text-kumo-subtle group-open/destination:rotate-90"
                        />

                        <span className="wrap-anywhere">
                            {destination.accountName}
                        </span>
                    </span>

                    <span
                        className={cn(
                            "rounded-sm px-1.5 py-px text-xs leading-4",
                            TONE_STYLES[tone].badge,
                        )}
                    >
                        {action}
                    </span>

                    <span className="text-right tabular-nums">
                        {money(destination.amount, currency)}
                    </span>
                </summary>

                <ul className="space-y-1.5 pt-1 pb-3 pl-5 text-xs text-kumo-subtle">
                    {destination.items.map((item) => (
                        <li
                            className="flex items-baseline justify-between gap-2"
                            key={item.link?.id ?? item.name}
                        >
                            {item.link ? (
                                <TextLink
                                    href={item.link.href}
                                    prefetch={false}
                                    className="min-w-0 text-xs wrap-anywhere"
                                >
                                    {item.name}
                                </TextLink>
                            ) : (
                                <span className="min-w-0 wrap-anywhere">
                                    {item.name}
                                </span>
                            )}

                            <span className="shrink-0 tabular-nums">
                                {money(item.amount, currency)}
                            </span>
                        </li>
                    ))}
                </ul>
            </details>
        </li>
    );
};
