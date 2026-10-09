"use client";

import { Button } from "@repo/design-system/components/kumo/components/button";
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@repo/design-system/components/table";
import { IconArchive, IconPencil, IconReceipt } from "@tabler/icons-react";
import { useState } from "react";
import { useWealth, useWealthCommand } from "@/lib/wealth/client";
import { dateLabel, money, percent } from "@/lib/wealth/format";
import { ANNUAL_PERIODS, FREQUENCY_LABELS } from "@/lib/wealth/presentation";
import type { BankAccount, Liability } from "@/lib/wealth/types";
import { CollectionFooter } from "./collection-footer";
import { CurrencyField, LoanFields, readLoan } from "./common-fields";
import {
    EntryDialog,
    Field,
    FormGrid,
    fieldNumber,
    fieldText,
    MoneyField,
    SelectField,
    today,
} from "./form";
import {
    EmptyState,
    LoadState,
    Metrics,
    Notice,
    Section,
    TextLink,
    Workspace,
} from "./workspace";

export function LiabilitiesView() {
    const [page, setPage] = useState(1);
    const query = useWealth(page);
    const data = query.data;
    return (
        <Workspace
            refined
            title="Liabilities"
            actions={
                <>
                    <TextLink href="/planning">Explore repayments</TextLink>
                    {data && <LoanDialog accounts={data.accounts} />}
                </>
            }
        >
            {!data ? (
                <LoadState
                    error={query.error}
                    retry={() => void query.refetch()}
                />
            ) : (
                <>
                    <Metrics
                        items={[
                            {
                                label: "Total liabilities",
                                value: money(data.summary.liabilities),
                                detail: "AUD · includes bank debts without a linked manual loan",
                            },
                            {
                                label: "Tracked loans",
                                value: data.pagination.liabilities.total,
                            },
                            {
                                label: "Scheduled per month",
                                value: money(
                                    data.liabilities
                                        .filter(
                                            (loan) => loan.currency === "AUD",
                                        )
                                        .reduce(
                                            (sum, loan) =>
                                                sum +
                                                (loan.minimumPayment *
                                                    ANNUAL_PERIODS[
                                                        loan.frequency
                                                    ]) /
                                                    12,
                                            0,
                                        ),
                                ),
                                detail: "Monthly equivalent · AUD loans shown",
                                help: "Annualises each scheduled payment to a monthly average. This is not a forecast of the payments due this month.",
                            },
                        ]}
                    />
                    <Section
                        title="Your loans and credit"
                        help="Follow the balance in your cached bank feed, or track repayments manually using your lender’s statement."
                    >
                        {data.liabilities.length ? (
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>Liability</TableHead>
                                        <TableHead>Balance owing</TableHead>
                                        <TableHead>Interest rate</TableHead>
                                        <TableHead>Scheduled payment</TableHead>
                                        <TableHead>Bank link</TableHead>
                                        <TableHead>
                                            <span className="sr-only">
                                                Actions
                                            </span>
                                        </TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {data.liabilities.map((loan) => (
                                        <TableRow key={loan.id}>
                                            <TableCell>
                                                <div className="font-medium">
                                                    {loan.name}
                                                </div>
                                                <p className="mt-1 text-kumo-subtle text-sm">
                                                    {loan.type === "credit"
                                                        ? "Credit card"
                                                        : loan.type ===
                                                            "vehicle"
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
                                                    {loan.balanceSource ===
                                                    "bank"
                                                        ? `Bank feed · ${loan.bankFreshness ?? "unavailable"} · ${dateLabel(loan.bankObservedAt)}`
                                                        : "Manual balance"}
                                                </p>
                                            </TableCell>
                                            <TableCell>
                                                {percent(loan.interestRate)}{" "}
                                                p.a.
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
                                                {loan.linkedAccountId
                                                    ? (data.accounts.find(
                                                          (account) =>
                                                              account.id ===
                                                              loan.linkedAccountId,
                                                      )?.name ??
                                                      "Linked account")
                                                    : "Manual"}
                                            </TableCell>
                                            <TableCell>
                                                <div className="flex justify-end gap-1">
                                                    {loan.balanceSource ===
                                                    "manual" ? (
                                                        <PaymentDialog
                                                            loan={loan}
                                                        />
                                                    ) : (
                                                        <TextLink
                                                            href={`/transactions?account=${encodeURIComponent(loan.linkedAccountId ?? "")}`}
                                                        >
                                                            Activity
                                                        </TextLink>
                                                    )}
                                                    <LoanDialog
                                                        loan={loan}
                                                        accounts={data.accounts}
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
                                action={<LoanDialog accounts={data.accounts} />}
                            />
                        )}
                        <CollectionFooter
                            {...data.pagination.liabilities}
                            onPage={setPage}
                        />
                    </Section>
                    <Notice>
                        A bank debit can include interest and fees. Stash only
                        reduces principal by the amount you confirm, so payments
                        don’t overstate how much debt you’ve cleared.
                    </Notice>
                </>
            )}
        </Workspace>
    );
}

function LoanDialog({
    loan,
    accounts,
}: {
    loan?: Liability;
    accounts: BankAccount[];
}) {
    const save = useWealthCommand();
    return (
        <EntryDialog
            title={loan ? "Edit liability" : "Add liability"}
            trigger={
                loan ? (
                    <Button
                        variant="ghost"
                        shape="square"
                        aria-label={`Edit ${loan.name}`}
                        icon={<IconPencil className="size-4" />}
                    />
                ) : undefined
            }
            onSubmit={(form, requestId) => {
                const liability = readLoan(
                    form,
                    fieldText(form, "currency"),
                    fieldText(form, "linkedAccountId") || null,
                );
                return save(
                    loan
                        ? {
                              action: "liability.update",
                              id: loan.id,
                              liability,
                              requestId,
                          }
                        : { action: "liability.create", liability, requestId },
                );
            }}
        >
            <LoanFields loan={loan} />
            <CurrencyField value={loan?.currency} />
            <SelectField
                name="linkedAccountId"
                label="Matching bank account"
                defaultValue={loan?.linkedAccountId ?? ""}
                help="Link the loan account itself, not the account you pay from. This prevents counting the same debt twice."
            >
                <option value="">No bank account — track manually</option>
                {loan?.linkedAccountId &&
                    !accounts.some(
                        (account) => account.id === loan.linkedAccountId,
                    ) && (
                        <option value={loan.linkedAccountId}>
                            Current linked account
                        </option>
                    )}
                {accounts.map((account) => (
                    <option key={account.id} value={account.id}>
                        {account.name} ({account.currency})
                    </option>
                ))}
            </SelectField>
            <SelectField
                name="balanceSource"
                label="Balance tracking"
                defaultValue={loan?.balanceSource ?? "manual"}
                help="Bank tracking uses the latest cached balance. Payments appear in account activity; Stash does not guess their principal and interest split."
            >
                <option value="manual">
                    Manual — update with recorded repayments
                </option>
                <option value="bank">
                    Automatic — use the linked bank account
                </option>
            </SelectField>
        </EntryDialog>
    );
}

function PaymentDialog({ loan }: { loan: Liability }) {
    const save = useWealthCommand();
    return (
        <EntryDialog
            title="Record a repayment"
            description={`${loan.name} · ${money(loan.currentBalance, loan.currency)} owing`}
            trigger={
                <Button
                    variant="ghost"
                    shape="square"
                    aria-label={`Record payment for ${loan.name}`}
                    icon={<IconReceipt className="size-4" />}
                />
            }
            onSubmit={(form, requestId) =>
                save({
                    action: "liability.payment",
                    id: loan.id,
                    principal: fieldNumber(form, "principal"),
                    interest: fieldNumber(form, "interest"),
                    fees: fieldNumber(form, "fees"),
                    date: fieldText(form, "date"),
                    requestId,
                })
            }
        >
            <FormGrid>
                <MoneyField
                    currency={loan.currency}
                    name="principal"
                    label="Principal paid"
                    help="Only the principal reduces your loan balance. Use the split from your lender’s statement; interest and fees are recorded separately."
                    max={loan.currentBalance}
                />
                <MoneyField
                    currency={loan.currency}
                    name="interest"
                    label="Interest paid"
                    defaultValue={0}
                />
            </FormGrid>
            <FormGrid>
                <MoneyField
                    currency={loan.currency}
                    name="fees"
                    label="Fees paid"
                    defaultValue={0}
                />
                <Field
                    name="date"
                    label="Payment date"
                    type="date"
                    defaultValue={today()}
                    max={today()}
                    required
                />
            </FormGrid>
        </EntryDialog>
    );
}

function ArchiveLoan({ loan }: { loan: Liability }) {
    const save = useWealthCommand();
    return (
        <EntryDialog
            title={`Archive ${loan.name}`}
            description="Remove this liability from current tracking. Recorded payments remain in its history. Clear any asset links before archiving."
            submitLabel="Archive liability"
            trigger={
                <Button
                    variant="ghost"
                    shape="square"
                    aria-label={`Archive ${loan.name}`}
                    icon={<IconArchive className="size-4" />}
                />
            }
            onSubmit={(_, requestId) =>
                save({ action: "liability.archive", id: loan.id, requestId })
            }
        >
            <p className="text-sm">
                Remaining balance: {money(loan.currentBalance, loan.currency)}
            </p>
        </EntryDialog>
    );
}
