"use client";

import { cn } from "@repo/design-system/lib/utils";
import { IconBuildingStore, IconHome } from "@tabler/icons-react";
import Image from "next/image";
import { useState } from "react";
import type { Transaction } from "@/lib/transactions/types";
import { BankLogo } from "../shared/bank-logo";

export function MerchantLogo({
    transaction,
    className,
    containerClassName,
    iconClassName,
}: {
    transaction: Transaction;
    className?: string;
    containerClassName?: string;
    iconClassName?: string;
}) {
    const [failedSource, setFailedSource] = useState<string | null>(null);
    if (transaction.presentation?.kind === "transfer")
        return (
            <BankLogo
                src={transaction.presentation.logo}
                useDomainIcon
                containerClassName={cn(
                    "relative flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-full border border-gray-300/60 bg-white p-1",
                    containerClassName,
                )}
                className={cn(
                    "relative size-full shrink-0 grow-0 rounded-full bg-white object-cover transition-opacity duration-150 motion-reduce:transition-none",
                    className,
                )}
            />
        );
    const src = transaction.presentation
        ? transaction.presentation.logo
        : transaction.merchantId
          ? `/api/merchants/${encodeURIComponent(transaction.merchantId)}/logo`
          : null;
    const Fallback =
        transaction.presentation?.kind === "rental"
            ? IconHome
            : IconBuildingStore;
    return (
        <div
            className={cn(
                "relative flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-full border border-gray-300/60 bg-white p-1",
                containerClassName,
            )}
        >
            {src && failedSource !== src ? (
                <Image
                    unoptimized
                    src={src}
                    width={36}
                    height={36}
                    alt=""
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    className={cn(
                        "size-full shrink-0 grow-0 rounded-full bg-white object-cover transition-opacity duration-150 motion-reduce:transition-none",
                        className,
                    )}
                    onError={() => setFailedSource(src)}
                />
            ) : (
                <Fallback
                    className={cn("size-5 text-kumo-subtle", iconClassName)}
                    aria-hidden="true"
                />
            )}
        </div>
    );
}
