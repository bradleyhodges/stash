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
import { IconPencil, IconPlus } from "@tabler/icons-react";
import { useState } from "react";
import { useWealth, useWealthCommand } from "@/lib/wealth/client";
import { dateLabel, money } from "@/lib/wealth/format";
import type { SuperAccount, SuperContribution } from "@/lib/wealth/types";
import { CollectionFooter } from "./collection-footer";
import { CurrencyField } from "./common-fields";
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
    Workspace,
} from "./workspace";

export function SuperView() {
    const [page, setPage] = useState(1);
    const query = useWealth(page);
    const data = query.data;
    return (
        <Workspace
            refined
            title="Superannuation"
            description="Keep your retirement savings visible, with dated balances and a separate contribution record."
            actions={<SuperDialog />}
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
                                label: "Total super balance",
                                value: money(data.summary.super),
                                detail: "AUD · included in net worth",
                            },
                            {
                                label: "Super accounts",
                                value: data.pagination.superAccounts.total,
                            },
                            {
                                label: "Contribution records",
                                value: data.pagination.superContributions.total,
                            },
                        ]}
                    />
                    <Section
                        title="Your super accounts"
                        help="Use a current statement balance, including investment returns, fees and insurance."
                    >
                        {data.superAccounts.length ? (
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>Fund or account</TableHead>
                                        <TableHead>Balance</TableHead>
                                        <TableHead>Balance date</TableHead>
                                        <TableHead>
                                            <span className="sr-only">
                                                Actions
                                            </span>
                                        </TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {data.superAccounts.map((account) => (
                                        <TableRow key={account.id}>
                                            <TableCell className="font-medium">
                                                {account.name}
                                            </TableCell>
                                            <TableCell className="font-medium tabular-nums">
                                                {money(
                                                    account.balance,
                                                    account.currency,
                                                )}
                                            </TableCell>
                                            <TableCell>
                                                {dateLabel(account.balanceDate)}
                                            </TableCell>
                                            <TableCell>
                                                <div className="flex justify-end gap-2">
                                                    <ContributionDialog
                                                        account={account}
                                                    />
                                                    <SuperDialog
                                                        account={account}
                                                    />
                                                </div>
                                            </TableCell>
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                        ) : (
                            <EmptyState
                                title="Add your super fund"
                                description="Start with a balance from your latest statement. Then record contributions and refresh the balance as new statements arrive."
                                action={<SuperDialog />}
                            />
                        )}
                        <CollectionFooter
                            {...data.pagination.superAccounts}
                            onPage={setPage}
                        />
                    </Section>
                    <Section
                        title="Contributions"
                        help="Employer, salary sacrifice and personal contributions are kept distinct."
                    >
                        {data.superContributions.length ? (
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>Date</TableHead>
                                        <TableHead>Account</TableHead>
                                        <TableHead>Type</TableHead>
                                        <TableHead>
                                            Gross contribution
                                        </TableHead>
                                        <TableHead>Contributions tax</TableHead>
                                        <TableHead>Net contribution</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {data.superContributions.map((item) => (
                                        <TableRow key={item.id}>
                                            <TableCell>
                                                {dateLabel(item.date)}
                                            </TableCell>
                                            <TableCell>
                                                {item.accountName}
                                            </TableCell>
                                            <TableCell>
                                                {item.type.replaceAll("-", " ")}
                                            </TableCell>
                                            <TableCell className="tabular-nums">
                                                {money(
                                                    item.amount,
                                                    item.currency,
                                                )}
                                            </TableCell>
                                            <TableCell className="tabular-nums">
                                                {money(item.tax, item.currency)}
                                            </TableCell>
                                            <TableCell className="tabular-nums">
                                                {money(
                                                    item.amount - item.tax,
                                                    item.currency,
                                                )}
                                            </TableCell>
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                        ) : (
                            <p className="py-6 text-kumo-subtle text-sm">
                                No contributions recorded yet.
                            </p>
                        )}
                        <CollectionFooter
                            {...data.pagination.superContributions}
                            onPage={setPage}
                        />
                    </Section>
                    <Notice>
                        Your recorded fund balance is the source of truth for
                        net worth. Contribution history supports tracking; it is
                        not a substitute for the fund’s statement.
                    </Notice>
                </>
            )}
        </Workspace>
    );
}

function SuperDialog({ account }: { account?: SuperAccount }) {
    const save = useWealthCommand();
    return (
        <EntryDialog
            title={account ? "Update super balance" : "Add super account"}
            description="Record the balance as at the date on your statement."
            trigger={
                account ? (
                    <Button
                        variant="ghost"
                        shape="square"
                        aria-label={`Update ${account.name}`}
                        icon={<IconPencil className="size-4" />}
                    />
                ) : undefined
            }
            onSubmit={(form, requestId) => {
                const input = {
                    name: fieldText(form, "name"),
                    balance: fieldNumber(form, "balance"),
                    balanceDate: fieldText(form, "balanceDate"),
                    currency: fieldText(form, "currency"),
                };
                return save(
                    account
                        ? {
                              action: "super.update",
                              id: account.id,
                              account: input,
                              requestId,
                          }
                        : { action: "super.create", account: input, requestId },
                );
            }}
        >
            <Field
                name="name"
                label="Fund or account name"
                maxLength={160}
                defaultValue={account?.name}
                required
            />
            <FormGrid>
                <MoneyField
                    name="balance"
                    label="Current balance"
                    defaultValue={account?.balance}
                />
                <Field
                    name="balanceDate"
                    label="Balance date"
                    type="date"
                    defaultValue={account?.balanceDate ?? today()}
                    max={today()}
                    required
                />
            </FormGrid>
            <CurrencyField value={account?.currency} />
        </EntryDialog>
    );
}

function ContributionDialog({ account }: { account: SuperAccount }) {
    const save = useWealthCommand();
    return (
        <EntryDialog
            title="Record contribution"
            description={`Record a contribution to ${account.name}. Keep gross amount and contributions tax separate.`}
            trigger={
                <Button
                    variant="secondary"
                    size="sm"
                    icon={<IconPlus className="size-4" />}
                >
                    Contribution
                </Button>
            }
            onSubmit={(form, requestId) =>
                save({
                    action: "super.contribution",
                    accountId: account.id,
                    type: fieldText(form, "type") as SuperContribution["type"],
                    amount: fieldNumber(form, "amount"),
                    tax: fieldNumber(form, "tax"),
                    date: fieldText(form, "date"),
                    requestId,
                })
            }
        >
            <SelectField name="type" label="Contribution type">
                <option value="employer">Employer</option>
                <option value="salary-sacrifice">Salary sacrifice</option>
                <option value="personal">Personal</option>
            </SelectField>
            <FormGrid>
                <MoneyField
                    name="amount"
                    label={`Gross amount (${account.currency})`}
                    min="0.01"
                />
                <MoneyField
                    name="tax"
                    label="Contributions tax"
                    defaultValue={0}
                />
            </FormGrid>
            <Field
                name="date"
                label="Contribution date"
                type="date"
                defaultValue={today()}
                max={today()}
                required
            />
        </EntryDialog>
    );
}
