"use client";

import { Button } from "@repo/design-system/components/button";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@repo/design-system/components/dialog";
import type { JSX } from "react";
import type { Transaction } from "@/lib/transactions/types";
import { MerchantLogo } from "./merchant-logo";

export const MerchantDialog = ({
    transaction,
    onClose,
}: {
    transaction: Transaction;
    onClose: () => void;
}): JSX.Element | null => {
    const details = transaction.merchantDetails;
    if (!details) return null;

    return (
        <Dialog
            open
            onOpenChange={(open) => {
                if (!open) onClose();
            }}
        >
            <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
                <DialogHeader className="pr-6">
                    <div className="flex items-center gap-3">
                        <MerchantLogo
                            transaction={{
                                ...transaction,
                                presentation: undefined,
                            }}
                            containerClassName="size-12"
                        />

                        <DialogTitle className="min-w-0 wrap-break-word">
                            {details.brand}
                        </DialogTitle>
                    </div>

                    <DialogDescription className="wrap-break-word">
                        {details.description ||
                            "Business details for this transaction."}
                    </DialogDescription>
                </DialogHeader>

                <dl className="space-y-4 text-sm">
                    {details.entity && (
                        <Detail label="Business name">{details.entity}</Detail>
                    )}

                    {details.abn && <Detail label="ABN">{details.abn}</Detail>}

                    {details.domain && (
                        <Detail label="Website">
                            <a
                                className="rounded underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring"
                                href={`https://${details.domain}`}
                                target="_blank"
                                rel="noopener noreferrer"
                            >
                                {details.domain}
                            </a>
                        </Detail>
                    )}

                    {details.help && (
                        <Detail label="Help">
                            <a
                                className="rounded underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring"
                                href={details.help}
                                target="_blank"
                                rel="noopener noreferrer"
                            >
                                Customer support
                            </a>
                        </Detail>
                    )}

                    {details.phone && (
                        <Detail label="Phone">{details.phone}</Detail>
                    )}
                </dl>

                {!details.entity &&
                    !details.abn &&
                    !details.domain &&
                    !details.help &&
                    !details.phone && (
                        <p className="text-sm text-muted-foreground">
                            No further business details are available yet.
                        </p>
                    )}

                <DialogFooter>
                    <Button onClick={onClose}>Done</Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
};

const Detail = ({
    label,
    children,
}: {
    label: string;
    children: React.ReactNode;
}) => (
    <div className="grid grid-cols-[7rem_minmax(0,1fr)] gap-3">
        <dt className="text-muted-foreground">{label}</dt>

        <dd className="min-w-0 wrap-break-word">{children}</dd>
    </div>
);
