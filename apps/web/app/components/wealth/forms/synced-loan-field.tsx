"use client";

import {
    Tooltip,
    TooltipContent,
    TooltipTrigger,
} from "@repo/design-system/components/tooltip";
import { cn } from "@repo/design-system/lib/utils";
import { IconLock, IconLockOpen2 } from "@tabler/icons-react";
import type { JSX, ReactNode } from "react";
import type { BankAccount } from "@/lib/wealth/types";

/** Disabled controls retain their effective values in the submitted form. */
export const SyncedLoanField = ({
    label,
    locked,
    available,
    onToggle,
    values,
    children,
    className,
    selectedAccount,
}: {
    label: string;
    locked: boolean;
    available: boolean;
    onToggle: () => void;
    values: Record<string, string>;
    children: ReactNode;
    className?: string;
    selectedAccount: BankAccount | null;
}): JSX.Element => {
    const explanation = locked
        ? `Synced from your ${selectedAccount?.institution} account. Click to unlock and prevent this value from being maintained automatically.`
        : `Manually set. Click to link this value from your ${selectedAccount?.institution} account and keep it synced.`;

    return (
        <div className={cn("relative min-w-0", className)}>
            <fieldset disabled={locked} className="min-w-0">
                {children}
            </fieldset>

            {locked &&
                Object.entries(values).map(([name, value]) => (
                    <input key={name} type="hidden" name={name} value={value} />
                ))}

            {(available || locked) && (
                <Tooltip>
                    <TooltipTrigger
                        render={<button type="button" />}
                        aria-label={`${locked ? "Unlock" : "Sync"} ${label.toLowerCase()}`}
                        aria-pressed={locked}
                        onClick={onToggle}
                        delay={600}
                        className="inset-e-0 absolute -top-1 flex size-7 items-center justify-center rounded-md text-kumo-subtle transition-colors hover:bg-kumo-tint hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 motion-reduce:transition-none"
                    >
                        {locked ? (
                            <IconLock
                                className="size-3.5"
                                strokeWidth={3}
                                aria-hidden="true"
                            />
                        ) : (
                            <IconLockOpen2
                                className="size-3.5 text-orange-700"
                                strokeWidth={3}
                                aria-hidden="true"
                            />
                        )}
                    </TooltipTrigger>

                    <TooltipContent className="max-w-60 text-center">
                        {explanation}
                    </TooltipContent>
                </Tooltip>
            )}
        </div>
    );
};
