"use client";

import {
    Tooltip,
    TooltipContent,
    TooltipTrigger,
} from "@repo/design-system/components/tooltip";
import { IconLink, IconLock } from "@tabler/icons-react";
import type { ReactNode } from "react";

/** Disabled controls retain their effective values in the submitted form. */
export function SyncedLoanField({
    label,
    locked,
    available,
    onToggle,
    values,
    children,
}: {
    label: string;
    locked: boolean;
    available: boolean;
    onToggle: () => void;
    values: Record<string, string>;
    children: ReactNode;
}) {
    const explanation = locked
        ? "Synced from your linked account. Unlock to maintain this value manually."
        : "Manually maintained. Link to use the value from your account and keep it synced.";
    return (
        <div className="relative min-w-0">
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
                        className="absolute end-0 top-0 flex size-7 items-center justify-center rounded-md text-kumo-subtle transition-colors hover:bg-kumo-tint hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 motion-reduce:transition-none"
                    >
                        {locked ? (
                            <IconLock className="size-3.5" aria-hidden="true" />
                        ) : (
                            <IconLink className="size-3.5" aria-hidden="true" />
                        )}
                    </TooltipTrigger>
                    <TooltipContent>{explanation}</TooltipContent>
                </Tooltip>
            )}
        </div>
    );
}
