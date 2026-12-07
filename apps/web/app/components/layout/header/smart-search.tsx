"use client";

import { Button } from "@repo/design-system/components/button";
import {
    Command,
    CommandDialog,
    CommandEmpty,
    CommandGroup,
    CommandInput,
    CommandItem,
    CommandList,
    CommandSeparator,
    CommandShortcut,
} from "@repo/design-system/components/command";
import {
    IconCalculator,
    IconCalendar,
    IconCreditCard,
    IconMoodSmile,
    IconSearch,
    IconSettings,
    IconUser,
} from "@tabler/icons-react";
import type { JSX } from "react";
import * as React from "react";

export const SmartSearch = (): JSX.Element => {
    const [open, setOpen] = React.useState(false);

    return (
        <>
            <div className="relative isolate flex w-full grow">
                <Button
                    className="relative m-0! w-full grow border-none p-0! shadow-none"
                    variant="ghost"
                    onClick={() => setOpen(true)}
                >
                    <div className="pointer-events-none absolute top-0 bottom-0 left-0 z-10 flex size-9.5 items-center justify-center">
                        <IconSearch className="size-4 opacity-40" />
                    </div>

                    <div className="z-0 h-9.5 w-full min-w-0 items-start rounded-md border border-input bg-white px-3 py-0 pl-9 text-left text-base leading-9.5 text-gray-400 shadow-xs transition-[color,box-shadow] outline-none selection:bg-primary selection:text-primary-foreground file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:bg-input/30 dark:aria-invalid:ring-destructive/40">
                        <span className="leading-none">
                            Search for users, settings, programs, and more
                        </span>
                    </div>
                </Button>
            </div>

            <CommandDialog open={open} onOpenChange={setOpen}>
                <Command>
                    <CommandInput placeholder="Search for users, settings, programs, and more" />

                    <CommandList>
                        <CommandEmpty>No results found.</CommandEmpty>

                        <CommandGroup heading="Suggestions">
                            <CommandItem>
                                <IconCalendar aria-hidden="true" />

                                <span>Calendar</span>
                            </CommandItem>

                            <CommandItem>
                                <IconMoodSmile aria-hidden="true" />

                                <span>Search Emoji</span>
                            </CommandItem>

                            <CommandItem>
                                <IconCalculator aria-hidden="true" />

                                <span>Calculator</span>
                            </CommandItem>
                        </CommandGroup>

                        <CommandSeparator />

                        <CommandGroup heading="Settings">
                            <CommandItem>
                                <IconUser aria-hidden="true" />

                                <span>Profile</span>

                                <CommandShortcut>⌘P</CommandShortcut>
                            </CommandItem>

                            <CommandItem>
                                <IconCreditCard aria-hidden="true" />

                                <span>Billing</span>

                                <CommandShortcut>⌘B</CommandShortcut>
                            </CommandItem>

                            <CommandItem>
                                <IconSettings aria-hidden="true" />

                                <span>Settings</span>

                                <CommandShortcut>⌘S</CommandShortcut>
                            </CommandItem>
                        </CommandGroup>
                    </CommandList>
                </Command>
            </CommandDialog>
        </>
    );
};
