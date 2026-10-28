import { IconArrowRight } from "@tabler/icons-react";
import Link from "next/link";
import { accountHealth, accountTypeLabel } from "@/lib/wealth/account-view";
import { money } from "@/lib/wealth/format";
import type { BankAccount } from "@/lib/wealth/types";
import { AccountLabel } from "../shared/account-label";
import { Status } from "../shared/status";
import styles from "./account-row.module.css";
import { AccountNicknameDialog } from "./nickname-dialog";

export function AccountRow({
    account,
    preferredCurrency,
}: {
    account: BankAccount;
    preferredCurrency?: string | null;
}) {
    const status = accountHealth(account);

    return (
        <div className="border-b-kumo-line/60 relative border-b last:border-0">
            <Link
                href={`/transactions?account=${encodeURIComponent(account.id)}`}
                prefetch={false}
                id={`account-${account.id}`}
                className={`group text-body hover:bg-primary/5 focus-visible:bg-primary/5 relative isolate grid min-h-(--row-h,3rem) scroll-mt-6 grid-cols-(--cols) items-center gap-2 py-2 pr-14 pl-4 text-base transition-colors xl:gap-6 ${styles.row}`}
            >
                <span className="space-1.5 flex min-w-0 flex-col">
                    <span className="font-medium wrap-break-word">
                        <AccountLabel
                            name={account.name}
                            logo={account.institutionLogo}
                        />
                    </span>
                    {preferredCurrency !== account.currency?.toUpperCase() && (
                        <span className="text-kumo-subtle md:block">
                            ({account.currency})
                        </span>
                    )}
                </span>
                <span className="text-kumo-subtle hidden font-mono xl:block">
                    •••• {account.number?.replaceAll(/x/g, "")}
                </span>
                <span className="text-kumo-subtle hidden xl:block">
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
                        className="text-kumo-subtle absolute right-0 size-4 opacity-50 transition-[translate,opacity] duration-150 group-hover:translate-x-0.5 group-hover:opacity-100 group-focus-visible:translate-x-0.5 group-focus-visible:opacity-100"
                    />
                </span>
            </Link>
            <div className="absolute top-1/2 right-2 -translate-y-1/2">
                <AccountNicknameDialog account={account} />
            </div>
        </div>
    );
}
