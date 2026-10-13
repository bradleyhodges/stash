import {
    Tooltip,
    TooltipContent,
    TooltipTrigger,
} from "@repo/design-system/components/tooltip";
import { cn } from "@repo/design-system/lib/utils";
import { IconLink } from "@tabler/icons-react";
import { dateLabel, money, percent } from "@/lib/wealth/format";
import { FREQUENCY_LABELS_SINGULAR } from "@/lib/wealth/presentation";
import type { Liability, WealthState } from "@/lib/wealth/types";
import styles from "../accounts/account-row.module.css";
import { BankLogo } from "../shared/bank-logo";
import { ArchiveLoan } from "./archive-loan";
import { LoanDialog } from "./loan-dialog";
import { PaymentDialog } from "./payment-dialog";

export function LiabilitiesRow({
    loan,
    accounts,
    currency,
}: {
    loan: Liability;
    accounts: WealthState["accounts"];
    currency: WealthState["reportingCurrency"];
}) {
    return (
        <div className="relative border-b border-b-kumo-line/60 last:border-0">
            <div
                className={cn(
                    "group relative isolate grid min-h-(--row-h,3rem) scroll-mt-6 grid-cols-(--cols) items-center gap-2 px-4 py-2 text-base text-body transition-colors xl:gap-6",
                    styles.row,
                )}
            >
                <span className="space-1.5 flex min-w-0 flex-col">
                    <span className="wrap-break-word font-medium">
                        {loan.name}
                    </span>
                </span>

                <span className="hidden flex-row items-center gap-1 xl:flex">
                    <span>{money(loan.effectiveBalance, loan.currency)}</span>

                    {loan.balanceSource === "bank" && (
                        <Tooltip>
                            <TooltipTrigger
                                render={
                                    <span className="-my-2 inline-flex size-6 shrink-0 grow-0 cursor-help items-center justify-center rounded-full text-green-600 transition-colors hover:bg-green-500/20 hover:text-green-700">
                                        <IconLink
                                            stroke={2.5}
                                            className="size-4"
                                        />
                                    </span>
                                }
                            />

                            <TooltipContent className="max-w-50 text-center">
                                <p>
                                    Balance was updated from your linked account
                                    on{" "}
                                    <span className="font-semibold">
                                        {dateLabel(loan.bankObservedAt)}
                                    </span>
                                </p>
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
                        <div className="flex max-w-fit grow-0 items-center gap-2">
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
                                {accounts.find(
                                    (account) =>
                                        account.id === loan.linkedAccountId,
                                )?.name ?? "Linked account"}
                            </span>
                        </div>
                    ) : (
                        <span className="inline-flex items-center gap-1 text-ellipsis whitespace-nowrap text-kumo-subtle text-xstruncate">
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
}
