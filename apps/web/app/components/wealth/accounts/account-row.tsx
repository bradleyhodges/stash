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
            prefetch={false}
            id={`account-${account.id}`}
            className="group grid min-h-(--row-h,3rem) scroll-mt-6 grid-cols-(--cols) items-center gap-2 border-b border-b-kumo-line/60 px-4 py-2 text-base text-body transition-colors last:border-0 target:bg-info-soft hover:bg-primary/5 focus-visible:bg-primary/5 data-linked-record:bg-info-soft xl:gap-6"
        >
            <span className="space-1.5 flex min-w-0 flex-col">
                <span className="font-medium">{account.name}</span>
                {preferredCurrency !== account.currency?.toUpperCase() && (
                    <span className="text-kumo-subtle md:block">
                        ({account.currency})
                    </span>
                )}
            </span>
            <span className="hidden font-mono text-kumo-subtle xl:block">
                •••• {account.number?.replaceAll(/x/g, "")}
            </span>
            <span className="hidden text-kumo-subtle xl:block">
                {accountTypeLabel(account.type)}
            </span>
            <span className="hidden xl:block">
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
            <span className="relative flex items-center justify-end pr-5 text-right font-medium tabular-nums">
                <span>{money(account.balance, account.currency)}</span>
                <IconArrowRight
                    aria-hidden="true"
                    className="absolute right-0 size-4 text-kumo-subtle opacity-50 transition-[translate,opacity] duration-150 group-hover:translate-x-0.5 group-hover:opacity-100 group-focus-visible:translate-x-0.5 group-focus-visible:opacity-100"
                />
            </span>
        </Link>
    );
}
