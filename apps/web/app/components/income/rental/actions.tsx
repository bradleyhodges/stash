"use client";

import { createDialogHandle } from "@repo/design-system/components/dialog";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuGroup,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from "@repo/design-system/components/dropdown-menu";
import { Button } from "@repo/design-system/components/kumo/components/button";
import { IconArchive, IconDots, IconPencil } from "@tabler/icons-react";
import type { ReactElement } from "react";
import { useRef, useState } from "react";
import type { IncomeState, RentalIncome } from "@/lib/income/types";
import { ArchiveIncome } from "../shared/archive";
import { RentalForm } from "./form";

/** Opens the edit and archive dialogs for an owner’s rental agreement. */
export const RentalActions = ({
    rental,
    state,
}: {
    rental: RentalIncome;
    state: IncomeState;
}): ReactElement => {
    const trigger = useRef<HTMLButtonElement>(null);
    const [edit] = useState(() => createDialogHandle());
    const [archive] = useState(() => createDialogHandle());

    return (
        <>
            <DropdownMenu>
                <DropdownMenuTrigger
                    ref={trigger}
                    render={
                        <Button
                            variant="secondary"
                            shape="square"
                            className="size-11 lg:size-9"
                            aria-label={`Actions for ${rental.name}`}
                        />
                    }
                >
                    <IconDots
                        aria-hidden="true"
                        className="size-5 text-kumo-subtle"
                    />
                </DropdownMenuTrigger>

                <DropdownMenuContent align="end" className="min-w-52">
                    <DropdownMenuGroup>
                        <DropdownMenuItem onClick={() => edit.open(null)}>
                            <IconPencil aria-hidden="true" className="size-4" />
                            Edit agreement
                        </DropdownMenuItem>
                    </DropdownMenuGroup>

                    <DropdownMenuSeparator />

                    <DropdownMenuGroup>
                        <DropdownMenuItem
                            variant="destructive"
                            onClick={() => archive.open(null)}
                        >
                            <IconArchive
                                aria-hidden="true"
                                className="size-4"
                            />
                            Archive
                        </DropdownMenuItem>
                    </DropdownMenuGroup>
                </DropdownMenuContent>
            </DropdownMenu>

            <RentalForm
                state={state}
                rental={rental}
                handle={edit}
                finalFocus={trigger}
            />

            <ArchiveIncome
                action="rental.archive"
                id={rental.id}
                name={rental.name}
                handle={archive}
                finalFocus={trigger}
            />
        </>
    );
};
