"use client";

import { createDialogHandle } from "@repo/design-system/components/dialog";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuGroup,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from "@repo/design-system/components/dropdown-menu";
import { Button } from "@repo/design-system/components/kumo/components/button";
import { IconDots, IconPencil, IconPlus } from "@tabler/icons-react";
import { useRef, useState } from "react";

import type { SuperAccount } from "@/lib/wealth/types";

import { ContributionDialog } from "./contribution-dialog";
import { SuperDialog } from "./super-dialog";

export function SuperAccountActions({ account }: { account: SuperAccount }) {
    const trigger = useRef<HTMLButtonElement>(null);
    const [edit] = useState(() => createDialogHandle());
    const [contribution] = useState(() => createDialogHandle());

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
                            aria-label={`Actions for ${account.name}`}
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
                            Edit account & balance
                        </DropdownMenuItem>
                        <DropdownMenuItem
                            onClick={() => contribution.open(null)}
                        >
                            <IconPlus aria-hidden="true" className="size-4" />
                            Record contribution
                        </DropdownMenuItem>
                    </DropdownMenuGroup>
                </DropdownMenuContent>
            </DropdownMenu>
            <SuperDialog account={account} handle={edit} finalFocus={trigger} />
            <ContributionDialog
                account={account}
                handle={contribution}
                finalFocus={trigger}
            />
        </>
    );
}
