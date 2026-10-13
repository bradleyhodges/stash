import type {
    AllocationPlan,
    RoutedEntry,
} from "@repo/database/budget/allocation-types";
import { PLAN_FREQUENCIES } from "@repo/database/budget/schedule";
import { TableCell, TableRow } from "@repo/design-system/components/table";
import { IconArrowUpRight } from "@tabler/icons-react";
import { money } from "@/lib/wealth/format";
import { AccountLabel } from "../shared/account-label";
import { TextLink } from "../shared/text-link";
import { ToneBadge } from "../shared/visuals";
import { BudgetAssignmentDialog } from "./assignment-dialog";
import { ArchiveBudget, BudgetDialog } from "./dialog";
import { planSources } from "./item-filters";

export function BudgetItemRow({
    entry,
    plan,
}: {
    entry: RoutedEntry;
    plan: AllocationPlan;
}) {
    const account = plan.accounts.find(
        (account) =>
            account.id === entry.accountId &&
            account.currency === entry.currency,
    );
    return (
        <TableRow>
            <TableCell className="min-w-56 max-w-sm">
                <div className="flex flex-wrap items-center gap-2 font-medium">
                    {entry.name}
                    {!entry.active && (
                        <ToneBadge tone="blue">Upcoming</ToneBadge>
                    )}
                    {entry.issue && (
                        <ToneBadge tone="amber">Needs attention</ToneBadge>
                    )}
                </div>

                <p className="mt-1 text-kumo-subtle text-sm leading-5">
                    {entry.issue ??
                        (entry.merchant
                            ? `${entry.merchant} · ${entry.detail}`
                            : entry.detail)}
                </p>

                {!entry.schedule && !entry.issue && (
                    <p className="mt-1 text-kumo-subtle text-sm">
                        Add a payment date to include it in the calendar.
                    </p>
                )}
            </TableCell>

            <TableCell className="flex items-center gap-3 text-base text-kumo-subtle">
                {entry.category}
                {planSources[entry.source].label !== entry.category && (
                    <>
                        {planSources[entry.source].icon}
                        <span>{planSources[entry.source].label}</span>
                    </>
                )}
            </TableCell>

            <TableCell className="min-w-40 max-w-56 text-sm">
                {account ? (
                    <AccountLabel
                        name={account.name}
                        logo={account.institutionLogo}
                    />
                ) : (
                    <span className="text-kumo-subtle">Not assigned</span>
                )}
            </TableCell>

            <TableCell className="whitespace-nowrap text-right tabular-nums">
                {entry.amount === null
                    ? "Not set"
                    : money(entry.amount, entry.currency)}
                <div className="mt-1 text-kumo-subtle text-sm">
                    {PLAN_FREQUENCIES[entry.frequency]}
                </div>
            </TableCell>

            <TableCell
                className={`whitespace-nowrap text-right font-medium tabular-nums ${entry.direction === "income" ? "text-emerald-700 dark:text-emerald-400" : ""}`}
            >
                {entry.monthlyAmount === null
                    ? "Not available"
                    : `${entry.direction === "income" ? "+" : "−"}${money(entry.monthlyAmount, entry.currency)}`}
            </TableCell>

            <TableCell>
                <div className="flex items-center justify-end gap-1">
                    <BudgetAssignmentDialog entry={entry} plan={plan} />
                    {entry.budget ? (
                        <div className="flex justify-end gap-1">
                            <BudgetDialog budget={entry.budget} />
                            <ArchiveBudget budget={entry.budget} />
                        </div>
                    ) : (
                        <TextLink href={entry.href}>
                            <span className="flex items-center gap-1 whitespace-nowrap">
                                Manage
                                <IconArrowUpRight
                                    className="size-3.5"
                                    aria-hidden="true"
                                />
                            </span>
                        </TextLink>
                    )}
                </div>
            </TableCell>
        </TableRow>
    );
}
