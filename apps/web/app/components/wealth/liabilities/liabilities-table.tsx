import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@repo/design-system/components/table";
import type { ReactNode } from "react";
import { dateLabel, money, percent } from "@/lib/wealth/format";
import { FREQUENCY_LABELS } from "@/lib/wealth/presentation";
import type { WealthState } from "@/lib/wealth/types";
import { BankLogo } from "../shared/bank-logo";
import { CollectionFooter } from "../shared/collection-footer";
import { EmptyState } from "../shared/empty-state";
import { Section, SectionContent } from "../shared/section";
import { TextLink } from "../shared/text-link";
import { ArchiveLoan } from "./archive-loan";
import { LoanDialog } from "./loan-dialog";
import { PaymentDialog } from "./payment-dialog";

export function LiabilitiesTable({
    rows,
    pagination,
    onPage,
    header,
    accounts,
}: {
    rows: WealthState["liabilities"];
    pagination: WealthState["pagination"]["liabilities"];
    onPage: (page: number) => void;
    header: ReactNode;
    accounts: WealthState["accounts"];
}) {
    return (
        <Section>
            {header}
            <SectionContent>
                {rows.length ? (
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead>Liability</TableHead>
                                <TableHead>Balance owing</TableHead>
                                <TableHead>Interest rate</TableHead>
                                <TableHead>Scheduled payment</TableHead>
                                <TableHead>Bank link</TableHead>
                                <TableHead>
                                    <span className="sr-only">Actions</span>
                                </TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {rows.map((loan) => (
                                <TableRow key={loan.id}>
                                    <TableCell>
                                        <div className="font-medium">
                                            {loan.name}
                                        </div>
                                        <p className="mt-1 text-kumo-subtle text-sm">
                                            {loan.type === "credit"
                                                ? "Credit card"
                                                : loan.type === "vehicle"
                                                  ? "Vehicle finance"
                                                  : loan.type}
                                        </p>
                                    </TableCell>
                                    <TableCell className="font-medium tabular-nums">
                                        {money(
                                            loan.effectiveBalance,
                                            loan.currency,
                                        )}
                                        <p className="mt-1 text-kumo-subtle text-sm">
                                            {loan.balanceSource === "bank"
                                                ? `Bank feed · ${loan.bankFreshness ?? "unavailable"} · ${dateLabel(loan.bankObservedAt)}`
                                                : "Manual balance"}
                                        </p>
                                    </TableCell>
                                    <TableCell>
                                        {percent(loan.interestRate)} p.a.
                                    </TableCell>
                                    <TableCell>
                                        {money(
                                            loan.minimumPayment,
                                            loan.currency,
                                        )}{" "}
                                        ·{" "}
                                        {FREQUENCY_LABELS[
                                            loan.frequency
                                        ].toLowerCase()}
                                    </TableCell>
                                    <TableCell className="text-kumo-subtle">
                                        {loan.linkedAccountId ? (
                                            <div className="flex items-center gap-2">
                                                <BankLogo
                                                    src={loan.bankLogo}
                                                    containerClassName="rounded-full"
                                                    className="size-5 rounded-full"
                                                />
                                                <span>
                                                    {accounts.find(
                                                        (account) =>
                                                            account.id ===
                                                            loan.linkedAccountId,
                                                    )?.name ?? "Linked account"}
                                                </span>
                                            </div>
                                        ) : (
                                            "Manual"
                                        )}
                                    </TableCell>
                                    <TableCell>
                                        <div className="flex justify-end gap-1">
                                            {loan.balanceSource === "manual" ? (
                                                <PaymentDialog loan={loan} />
                                            ) : (
                                                <TextLink
                                                    href={`/transactions?account=${encodeURIComponent(loan.linkedAccountId ?? "")}`}
                                                >
                                                    Activity
                                                </TextLink>
                                            )}
                                            <LoanDialog
                                                loan={loan}
                                                accounts={accounts}
                                            />
                                            <ArchiveLoan loan={loan} />
                                        </div>
                                    </TableCell>
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                ) : (
                    <EmptyState
                        title="Bring your debts into focus"
                        description="Add a mortgage, vehicle loan, personal loan or credit card. You can also create finance while adding a property or vehicle."
                        action={<LoanDialog accounts={accounts} />}
                    />
                )}
                <CollectionFooter {...pagination} onPage={onPage} />
            </SectionContent>
        </Section>
    );
}
