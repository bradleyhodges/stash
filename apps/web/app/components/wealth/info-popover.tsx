"use client";

import { Button } from "@repo/design-system/components/button";
import {
    Popover,
    PopoverContent,
    PopoverDescription,
    PopoverTitle,
    PopoverTrigger,
} from "@repo/design-system/components/popover";
import { IconInfoCircle, IconX } from "@tabler/icons-react";
import { type ReactNode, useState } from "react";

/** On-demand help works with touch, keyboard, and the same modal stack as forms. */
export function InfoPopover({
    title,
    children,
}: {
    title: string;
    children: ReactNode;
}) {
    const [open, setOpen] = useState(false);
    return (
        <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger
                type="button"
                aria-label={`About ${title.toLowerCase()}`}
                className="relative -my-1 ml-0 inline-flex size-7 shrink-0 items-center justify-center rounded-full text-kumo-subtle transition-[background-color,color] after:absolute after:-inset-1.5 after:content-[''] hover:bg-kumo-tint hover:text-kumo-default focus-visible:outline-2 focus-visible:outline-primary"
            >
                <IconInfoCircle className="size-4" aria-hidden="true" />
            </PopoverTrigger>

            <PopoverContent
                align="start"
                className="z-[60] w-80 max-w-[calc(100vw-2rem)] gap-2 p-4"
            >
                <div className="flex items-start justify-between gap-3">
                    <PopoverTitle className="font-semibold">
                        {title}
                    </PopoverTitle>
                    <Button
                        variant="ghost"
                        size="icon"
                        type="button"
                        onClick={() => setOpen(false)}
                        aria-label="Close explanation"
                        className="-my-2 -mr-2 size-10 shrink-0 text-kumo-subtle"
                    >
                        <IconX className="size-4" aria-hidden="true" />
                    </Button>
                </div>
                <PopoverDescription className="text-kumo-subtle text-sm leading-6">
                    {children}
                </PopoverDescription>
            </PopoverContent>
        </Popover>
    );
}
