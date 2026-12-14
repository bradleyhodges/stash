"use client";

import { Button } from "@repo/design-system/components/button";
import { IconBuildingStore } from "@tabler/icons-react";
import {
    type JSX,
    lazy,
    Suspense,
    useRef,
    useState,
    useTransition,
} from "react";
import type { Transaction } from "@/lib/transactions/types";

// Keep the report form, uploads and validation out of both transaction table layouts.
const MerchantCorrection = lazy(async () => ({
    default: (await import("./dialog")).MerchantCorrection,
}));

/** Shares a lazy correction dialog between the merchant details and transaction editor. */
export const MerchantCorrectionAction = ({
    transaction,
}: {
    transaction: Transaction;
}): JSX.Element => {
    const [open, setOpen] = useState(false);
    const action = useRef<HTMLButtonElement>(null);
    const [opening, startOpening] = useTransition();

    return (
        <>
            <Button
                ref={action}
                type="button"
                variant={transaction.merchant ? "ghost" : "tertiary"}
                className="hover:bg-primary/10 hover:text-primary hover:ring-primary/40"
                icon={IconBuildingStore}
                loading={opening}
                onClick={() => startOpening(() => setOpen(true))}
                id="merchant"
            >
                {transaction.merchantDetails
                    ? "Fix match"
                    : "Find or report a merchant"}
            </Button>

            <Suspense
                fallback={
                    <span role="status">Opening merchant correction…</span>
                }
            >
                {open && (
                    <MerchantCorrection
                        transaction={transaction}
                        finalFocus={action}
                        onClose={() => setOpen(false)}
                    />
                )}
            </Suspense>
        </>
    );
};
