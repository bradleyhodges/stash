"use client";

import { cn } from "@repo/design-system/lib/utils";
import { IconHome } from "@tabler/icons-react";
import type { JSX } from "react";
import type { Transaction } from "@/lib/transactions/types";
import { BankLogo } from "../../../shared/bank-logo";
import { BusinessLogo } from "../../../shared/business-logo";

export const MerchantLogo = ({
    transaction,
    className,
    containerClassName,
    iconClassName,
    ...props
}: {
    transaction: Transaction;
    className?: string;
    containerClassName?: string;
    iconClassName?: string;
} & React.HTMLAttributes<HTMLSpanElement>): JSX.Element => {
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
                {...props}
            />
        );

    return (
        <BusinessLogo
            sources={[
                transaction.presentation?.logo,
                transaction.merchantId && !transaction.presentation?.logoDomain
                    ? `/api/merchants/${encodeURIComponent(transaction.merchantId)}/logo`
                    : null,
                transaction.merchantId && !transaction.presentation?.logoDomain
                    ? `/_core/logos/merchants/${encodeURIComponent(transaction.merchantId)}`
                    : null,
            ]}
            domain={
                transaction.presentation?.logoDomain ??
                (transaction.merchantDetails?.source
                    ? undefined
                    : transaction.merchantDetails?.domain)
            }
            className={className}
            containerClassName={containerClassName}
            iconClassName={iconClassName}
            fallback={
                transaction.presentation?.kind === "rental" ? (
                    <IconHome
                        className={cn("size-5 text-gray-500", iconClassName)}
                    />
                ) : undefined
            }
            {...props}
        />
    );
};
