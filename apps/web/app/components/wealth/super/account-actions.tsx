"use client";

import { Button } from "@repo/design-system/components/button";
import { createDialogHandle } from "@repo/design-system/components/dialog";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuGroup,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from "@repo/design-system/components/dropdown-menu";
import { IconDots, IconPencil, IconPlus } from "@tabler/icons-react";
import type { JSX } from "react";
import { useRef, useState } from "react";
import type { SuperAccount } from "@/lib/wealth/types";
import { ContributionDialog } from "./contribution-dialog";
import { SuperDialog } from "./super-dialog";

/**
 * Opens the edit and contribution dialogs independently from the account menu.
 *
 * @param props - The super account used by both actions.
 */
export const SuperAccountActions = ({
    account,
}: {
    account: SuperAccount;
}): JSX.Element => {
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
};
