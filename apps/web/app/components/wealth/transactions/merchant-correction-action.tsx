"use client";

import { Button } from "@repo/design-system/components/button";
import { IconBuildingStore } from "@tabler/icons-react";
import dynamic from "next/dynamic";
import { type JSX, useRef, useState } from "react";
import type { Transaction } from "@/lib/transactions/types";

const MerchantCorrection = dynamic(() =>
    import("./merchant-correction").then(
        ({ MerchantCorrection }) => MerchantCorrection,
    ),
);

/** Shares a lazy correction dialog between the merchant details and transaction editor. */
export const MerchantCorrectionAction = ({
    transaction,
}: {
    transaction: Transaction;
}): JSX.Element => {
    const [open, setOpen] = useState(false);
    const action = useRef<HTMLButtonElement>(null);

    return (
        <>
            <Button
                ref={action}
                type="button"
                variant="ghost"
                icon={IconBuildingStore}
                className="min-h-11"
                onClick={() => setOpen(true)}
            >
                {transaction.merchantDetails
                    ? "Correct merchant"
                    : "Find or report a merchant"}
            </Button>

            {open && (
                <MerchantCorrection
                    transaction={transaction}
                    finalFocus={action}
                    onClose={() => setOpen(false)}
                />
            )}
        </>
    );
};
