import {
    Tooltip,
    TooltipContent,
    TooltipTrigger,
} from "@repo/design-system/components/tooltip";
import { cn } from "@repo/design-system/lib/utils";
import { IconLink } from "@tabler/icons-react";
import type { JSX } from "react";
import Link from "@/lib/link";
import { dateLabel, money, percent } from "@/lib/wealth/format";
import { FREQUENCY_LABELS_SINGULAR } from "@/lib/wealth/presentation";
import type { Liability, WealthState } from "@/lib/wealth/types";
import styles from "../accounts/row.module.css";
import { BankLogo } from "../shared/bank-logo";
import { ArchiveLoan } from "./archive-loan";
import { LoanDialog } from "./loan-dialog";
import { PaymentDialog } from "./payment-dialog";

export const LiabilitiesRow = ({
    loan,
    accounts,
    currency,
}: {
    loan: Liability;
    accounts: WealthState["accounts"];
    currency: WealthState["reportingCurrency"];
}): JSX.Element => {
    const accountName =
        accounts.find((account) => account.id === loan.linkedAccountId)?.name ??
        "Linked account";
    const balanceStatus =
        loan.effectiveBalance === null
            ? "Linked bank balance is unavailable."
            : loan.bankObservedAt
              ? `Bank balance last updated ${dateLabel(loan.bankObservedAt)}.${loan.bankFreshness === "stale" || loan.bankFreshness === "unavailable" ? " The bank feed may be out of date." : ""}`
              : "Linked bank balance. The last update time is not recorded.";

    return (
        <div className="relative border-b border-b-kumo-line/60 last:border-0">
            <div
                className={cn(
                    "group text-body relative isolate grid min-h-(--row-h,3rem) scroll-mt-6 grid-cols-(--cols) items-center gap-2 px-4 py-2 text-base transition-colors xl:gap-6",
                    styles.row,
                )}
            >
                <span className="space-1.5 flex min-w-0 flex-col">
                    <span className="font-medium wrap-break-word">
                        {loan.name}
                    </span>

                    <span className="text-sm text-kumo-subtle xl:hidden">
                        {money(loan.effectiveBalance, loan.currency)}
                    </span>
                </span>

                <span className="hidden flex-row items-center gap-1 xl:flex">
                    <span>{money(loan.effectiveBalance, loan.currency)}</span>

                    {loan.balanceSource === "bank" && (
                        <Tooltip>
                            <TooltipTrigger
                                render={
                                    <button
                                        type="button"
                                        aria-label={balanceStatus}
                                        className="-my-2 inline-flex size-6 shrink-0 grow-0 cursor-help items-center justify-center rounded-full text-kumo-subtle transition-colors hover:bg-kumo-tint focus-visible:outline-2 focus-visible:outline-offset-2"
                                    >
                                        <IconLink
                                            stroke={2.5}
                                            className="size-4"
                                        />
                                    </button>
                                }
                            />

                            <TooltipContent className="max-w-50 text-center">
                                <p>{balanceStatus}</p>
                            </TooltipContent>
                        </Tooltip>
                    )}
                </span>

                <span className="hidden text-kumo-subtle xl:block">
                    {percent(loan.interestRate, 2)} p.a.
                </span>

                <span className="hidden font-medium text-kumo-subtle xl:block">
                    {money(loan.minimumPayment, loan.currency)}

                    <span className="text-xs">
                        {" / "}

                        {FREQUENCY_LABELS_SINGULAR[
                            loan.frequency
                        ].toLowerCase()}
                    </span>
                </span>

                <span className="hidden font-medium xl:block">
                    {loan.linkedAccountId ? (
                        <Link
                            naked
                            href={`/transactions?account=${encodeURIComponent(loan.linkedAccountId)}`}
                            prefetch={false}
                            aria-label={`View transactions for ${accountName}`}
                            className="flex max-w-fit grow-0 items-center gap-2 rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2"
                        >
                            <div className="relative size-7 shrink-0 grow-0">
                                <BankLogo
                                    src={loan.bankLogo}
                                    containerClassName="rounded-full z-5 relative"
                                    className="size-5 rounded-full"
                                />

                                <div className="absolute -right-0.75 -bottom-0.75 z-10 size-4">
                                    <IconLink
                                        stroke={8}
                                        className="absolute top-0 left-0 z-0 size-4 text-white"
                                    />

                                    <IconLink
                                        stroke={2}
                                        className="absolute top-0 left-0 z-5 size-4 text-green-600"
                                    />
                                </div>
                            </div>

                            <span className="truncate text-ellipsis">
                                {accountName}
                            </span>
                        </Link>
                    ) : (
                        <span className="text-xstruncate inline-flex items-center gap-1 text-ellipsis whitespace-nowrap text-kumo-subtle">
                            No linked account
                        </span>
                    )}
                </span>

                <div className="flex justify-end gap-1">
                    {loan.balanceSource === "manual" && (
                        <PaymentDialog loan={loan} />
                    )}

                    <LoanDialog
                        loan={loan}
                        accounts={accounts}
                        currency={currency}
                    />

                    <ArchiveLoan loan={loan} />
                </div>
            </div>
        </div>
    );
};
