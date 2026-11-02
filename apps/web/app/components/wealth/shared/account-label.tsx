import { cn } from "@repo/design-system/lib/utils";

import { BankLogo } from "./bank-logo";

/** Keep bank identity beside account names, including accounts without a cached logo. */
export function AccountLabel({
    name,
    logo,
    className,
    containerClassName,
    labelClassName,
}: {
    name: string;
    logo?: string | null;
    className?: string;
    containerClassName?: string;
    labelClassName?: string;
}) {
    return (
        <span
            className={cn(
                "inline-flex max-w-full min-w-0 items-center gap-2 align-middle",
                className,
            )}
        >
            <BankLogo
                src={logo}
                containerClassName={cn(
                    "size-5 rounded-full",
                    containerClassName,
                )}
                className="size-4 rounded-full"
                iconClassName="size-3"
            />

            <span className={cn("truncate", labelClassName)} title={name}>
                {name}
            </span>
        </span>
    );
}
