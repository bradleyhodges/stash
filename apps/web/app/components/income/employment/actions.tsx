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
import type { Employment, IncomeState } from "@/lib/income/types";
import { ArchiveIncome } from "../shared/archive";
import { EmploymentForm } from "./form";

/** Opens the edit and archive dialogs for an employment record. */
export const EmploymentActions = ({
    employment,
    state,
}: {
    employment: Employment;
    state: IncomeState;
}): ReactElement => {
    const actionTrigger = useRef<HTMLButtonElement>(null);
    const [editDialog] = useState(() => createDialogHandle());
    const [archiveDialog] = useState(() => createDialogHandle());

    return (
        <div className="flex items-center gap-1">
            <DropdownMenu>
                <DropdownMenuTrigger
                    ref={actionTrigger}
                    render={
                        <Button
                            variant="secondary"
                            className="h-8! min-h-[unset]! w-auto!"
                        />
                    }
                >
                    <IconDots
                        stroke={3}
                        aria-hidden="true"
                        className="size-5 shrink-0 grow-0 opacity-60"
                    />

                    <span className="sr-only">Actions</span>
                </DropdownMenuTrigger>

                <DropdownMenuContent
                    side="top"
                    align="end"
                    className="w-fit min-w-42"
                >
                    <DropdownMenuGroup>
                        <DropdownMenuItem onClick={() => editDialog.open(null)}>
                            <IconPencil
                                stroke={2}
                                aria-hidden="true"
                                className="size-4 text-[#898989]/80! transition-colors"
                            />

                            <span>Modify</span>
                        </DropdownMenuItem>
                    </DropdownMenuGroup>

                    <DropdownMenuSeparator />

                    <DropdownMenuGroup>
                        <DropdownMenuItem
                            variant="destructive"
                            onClick={() => archiveDialog.open(null)}
                        >
                            <IconArchive
                                stroke={2}
                                aria-hidden="true"
                                className="size-4 transition-colors"
                            />

                            <span>Archive</span>
                        </DropdownMenuItem>
                    </DropdownMenuGroup>
                </DropdownMenuContent>
            </DropdownMenu>

            <EmploymentForm
                state={state}
                employment={employment}
                handle={editDialog}
                finalFocus={actionTrigger}
            />

            <ArchiveIncome
                action="employment.archive"
                id={employment.id}
                name={employment.employerName ?? "Employment"}
                handle={archiveDialog}
                finalFocus={actionTrigger}
            />
        </div>
    );
};
