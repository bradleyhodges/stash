import { cn } from "@repo/design-system/lib/utils";
import type { ComponentProps, ReactNode } from "react";
import { InfoPopover } from "../info-popover";
import styles from "../workspace-motion.module.css";

export function Metrics({
    items,
    className,
    ...props
}: ComponentProps<"dl"> & {
    items: {
        label: string;
        value: ReactNode;
        detail?: string;
        help?: string;
    }[];
}) {
    return (
        <dl
            className={cn(
                styles.metrics,
                "grid grid-cols-2 overflow-hidden rounded-lg border border-kumo-line bg-background lg:flex",
                className,
            )}
            {...props}
        >
            {items.map((item) => (
                <div
                    key={item.label}
                    className="min-w-0 flex-1 border-kumo-line p-4 last:odd:col-span-2 even:border-l lg:border-l lg:p-5 lg:first:border-l-0 max-lg:[&:nth-child(n+3)]:border-t"
                >
                    <dt className="flex min-h-3 items-center gap-1 text-kumo-subtle text-sm">
                        {item.label}
                        {item.help && (
                            <InfoPopover title={item.label}>
                                {item.help}
                            </InfoPopover>
                        )}
                    </dt>
                    <dd className="mt-2 font-semibold text-2xl tabular-nums tracking-tight">
                        {item.value}
                    </dd>
                    {item.detail && (
                        <p className="mt-1 text-kumo-subtle text-xs leading-5">
                            {item.detail}
                        </p>
                    )}
                </div>
            ))}
        </dl>
    );
}
