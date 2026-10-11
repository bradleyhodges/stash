import { IconArrowRight } from "@tabler/icons-react";
import Link from "next/link";
import { accountHealth, accountTypeLabel } from "@/lib/wealth/account-view";
import { money } from "@/lib/wealth/format";
import type { BankAccount } from "@/lib/wealth/types";
import { Status } from "../shared/status";

export function AccountRow({
    account,
    preferredCurrency,
}: {
    account: BankAccount;
    preferredCurrency?: string | null;
}) {
    const status = accountHealth(account);
    return (
        <Link
            href={`/transactions?account=${encodeURIComponent(account.id)}`}
            id={`account-${account.id}`}
            className="group grid min-h-(--row-h,3rem) scroll-mt-6 grid-cols-(--cols) items-center gap-2 border-b border-b-kumo-line/60 px-6 py-2 text-base text-body transition-all last:border-0 target:bg-info-soft hover:bg-primary/5 data-linked-record:bg-info-soft xl:gap-6"
        >
            <span className="space-1.5 flex min-w-0 flex-col">
                <span className="font-medium transition-colors group-hover:text-primary">
                    {account.name}
                </span>
                {preferredCurrency !== account.currency?.toUpperCase() && (
                    <span className="text-gray-600/60 md:block">
                        ({account.currency})
                    </span>
                )}
            </span>
            <span className="hidden font-mono text-gray-600/60 transition-colors group-hover:text-gray-800 md:block">
                •••• {account.number?.replaceAll(/x/g, "")}
            </span>
            <span className="hidden text-gray-600/60 transition-colors group-hover:text-gray-800 md:block">
                {accountTypeLabel(account.type)}
            </span>
            <span className="hidden md:block">
                <Status
                    tone={status === "recent" ? "good" : "warning"}
                    className="-ml-1"
                >
                    {status === "recent"
                        ? "Available"
                        : status === "older"
                          ? "Stale"
                          : "Unavailable"}
                </Status>
            </span>
            <span className="flex flex-row items-center justify-end text-right font-medium tabular-nums transition-colors group-hover:text-primary">
                <span className="transition-all">
                    {money(account.balance, account.currency)}
                </span>
                <div className="-mr-4 size-4 opacity-0 transition-all group-hover:mr-0 group-hover:ml-1 group-hover:translate-x-1 group-hover:opacity-100">
                    <IconArrowRight className="size-4" />
                </div>
            </span>
        </Link>
    );
}
