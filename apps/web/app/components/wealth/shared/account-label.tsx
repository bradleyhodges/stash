import { cn } from "@repo/design-system/lib/utils";
import { BankLogo } from "./bank-logo";

/** Keep bank identity beside account names, including accounts without a cached logo. */
export function AccountLabel({
    name,
    logo,
    className,
}: {
    name: string;
    logo?: string | null;
    className?: string;
}) {
    return (
        <span
            className={cn(
                "inline-flex min-w-0 max-w-full items-center gap-2 align-middle",
                className,
            )}
        >
            <BankLogo
                src={logo}
                containerClassName="size-5 rounded-full"
                className="size-4 rounded-full"
                iconClassName="size-3"
            />
            <span className="truncate" title={name}>
                {name}
            </span>
        </span>
    );
}
