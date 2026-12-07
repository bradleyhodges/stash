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
import {
    IconArrowsExchange,
    IconCash,
    IconDots,
    IconPencil,
} from "@tabler/icons-react";
import type { JSX } from "react";
import { useRef, useState } from "react";
import type { Holding } from "@/lib/wealth/types";
import { DividendDialog } from "./dividend-dialog";
import { PriceDialog } from "./price-dialog";
import { TradeDialog } from "./trade-dialog";

/**
 * Opens separate dialogs for trading, recording a price and recording a dividend.
 *
 * @param props - The holding that receives each action.
 */
export const HoldingActions = ({
    holding,
}: {
    holding: Holding;
}): JSX.Element => {
    const trigger = useRef<HTMLButtonElement>(null);
    const [trade] = useState(() => createDialogHandle());
    const [price] = useState(() => createDialogHandle());
    const [dividend] = useState(() => createDialogHandle());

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
                            aria-label={`Actions for ${holding.symbol}`}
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
                        <DropdownMenuItem onClick={() => trade.open(null)}>
                            <IconArrowsExchange
                                aria-hidden="true"
                                className="size-4"
                            />
                            Record trade
                        </DropdownMenuItem>

                        <DropdownMenuItem onClick={() => price.open(null)}>
                            <IconPencil aria-hidden="true" className="size-4" />
                            Update price
                        </DropdownMenuItem>

                        <DropdownMenuItem onClick={() => dividend.open(null)}>
                            <IconCash aria-hidden="true" className="size-4" />
                            Record distribution
                        </DropdownMenuItem>
                    </DropdownMenuGroup>
                </DropdownMenuContent>
            </DropdownMenu>

            <TradeDialog
                holding={holding}
                handle={trade}
                finalFocus={trigger}
            />

            <PriceDialog
                holding={holding}
                handle={price}
                finalFocus={trigger}
            />

            <DividendDialog
                holding={holding}
                handle={dividend}
                finalFocus={trigger}
            />
        </>
    );
};
