import { IconSearch } from "@tabler/icons-react";
import { Command as CommandPrimitive } from "cmdk";

import { cn } from "../lib/utils";
import { InputGroup, InputGroupAddon } from "./ui/input-group";

export {
    Command,
    CommandDialog,
    CommandEmpty,
    CommandGroup,
    CommandItem,
    CommandList,
    CommandSeparator,
    CommandShortcut,
} from "./ui/command";

export function CommandInput({
    className,
    ...props
}: React.ComponentProps<typeof CommandPrimitive.Input>) {
    return (
        <div data-slot="command-input-wrapper" className="w-full p-1 pb-0">
            <InputGroup className="relative h-8! w-full rounded-lg! border-input/30 bg-input/30 shadow-none! *:data-[slot=input-group-addon]:pl-2!">
                <CommandPrimitive.Input
                    data-slot="command-input"
                    className={cn(
                        "absolute inset-0 top-0 right-0 bottom-0 left-0 size-full rounded-lg py-1.5 pr-3.5 pl-9! text-sm outline-hidden disabled:cursor-not-allowed disabled:opacity-50",
                        className,
                    )}
                    {...props}
                />

                <InputGroupAddon>
                    <IconSearch className="size-4 shrink-0 opacity-50" />
                </InputGroupAddon>
            </InputGroup>
        </div>
    );
}
