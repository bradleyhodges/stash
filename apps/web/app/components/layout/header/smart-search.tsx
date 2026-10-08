"use client";

import { Button } from "@repo/design-system/components/kumo/components/button";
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
} from "@repo/design-system/components/ui/command";
import { IconSearch } from "@tabler/icons-react";
import {
    CalculatorIcon,
    CalendarIcon,
    CreditCardIcon,
    SettingsIcon,
    SmileIcon,
    UserIcon,
} from "lucide-react";
import * as React from "react";

export const SmartSearch = () => {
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

                    <div className="z-0 h-9.5 w-full min-w-0 items-start rounded-md border border-input bg-white px-3 py-0 pl-9 text-left text-base text-gray-400 leading-9.5 shadow-xs outline-none transition-[color,box-shadow] selection:bg-primary selection:text-primary-foreground file:inline-flex file:h-7 file:border-0 file:bg-transparent file:font-medium file:text-foreground file:text-sm focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 md:text-sm dark:bg-input/30 dark:aria-invalid:ring-destructive/40">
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
                                <CalendarIcon />
                                <span>Calendar</span>
                            </CommandItem>
                            <CommandItem>
                                <SmileIcon />
                                <span>Search Emoji</span>
                            </CommandItem>
                            <CommandItem>
                                <CalculatorIcon />
                                <span>Calculator</span>
                            </CommandItem>
                        </CommandGroup>

                        <CommandSeparator />

                        <CommandGroup heading="Settings">
                            <CommandItem>
                                <UserIcon />
                                <span>Profile</span>
                                <CommandShortcut>⌘P</CommandShortcut>
                            </CommandItem>
                            <CommandItem>
                                <CreditCardIcon />
                                <span>Billing</span>
                                <CommandShortcut>⌘B</CommandShortcut>
                            </CommandItem>
                            <CommandItem>
                                <SettingsIcon />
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
