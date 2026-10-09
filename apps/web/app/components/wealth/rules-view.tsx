"use client";
import { Checkbox } from "@repo/design-system/components/checkbox";
import { Button } from "@repo/design-system/components/kumo/components/button";
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@repo/design-system/components/table";
import { IconPencil, IconTrash } from "@tabler/icons-react";
import { useId } from "react";
import {
    useTransactionCommand,
    useTransactions,
} from "@/lib/transactions/client";
import type { TransactionRule } from "@/lib/transactions/types";
import { EntryDialog, Field, FormGrid, fieldText, SelectField } from "./form";
import { EmptyState, LoadState, Notice, Status, Workspace } from "./workspace";

export function RulesView() {
    const query = useTransactions();
    return (
        <Workspace
            refined
            title="Transaction rules"
            description="Turn a familiar merchant or description into a category automatically."
            actions={<RuleDialog />}
        >
            {!query.data ? (
                <LoadState
                    error={query.error}
                    retry={() => void query.refetch()}
                />
            ) : query.data.rules.length ? (
                <Table>
                    <TableHeader>
                        <TableRow>
                            <TableHead>Rule</TableHead>
                            <TableHead>Description contains</TableHead>
                            <TableHead>Assign category</TableHead>
                            <TableHead>Status</TableHead>
                            <TableHead>
                                <span className="sr-only">Actions</span>
                            </TableHead>
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {query.data.rules.map((rule) => (
                            <TableRow key={rule.id}>
                                <TableCell className="font-medium">
                                    {rule.name}
                                </TableCell>
                                <TableCell>
                                    {rule.pattern}
                                    <div className="mt-1 text-kumo-subtle text-sm">
                                        {rule.direction === "any"
                                            ? "Money in or out"
                                            : rule.direction}
                                    </div>
                                </TableCell>
                                <TableCell>
                                    {rule.isTransfer
                                        ? "Transfer"
                                        : rule.category}
                                </TableCell>
                                <TableCell>
                                    <Status
                                        tone={rule.enabled ? "good" : "neutral"}
                                    >
                                        {rule.enabled ? "Active" : "Paused"}
                                    </Status>
                                </TableCell>
                                <TableCell>
                                    <div className="flex justify-end gap-1">
                                        <RuleDialog rule={rule} />
                                        <DeleteRule rule={rule} />
                                    </div>
                                </TableCell>
                            </TableRow>
                        ))}
                    </TableBody>
                </Table>
            ) : (
                <EmptyState
                    title="Make your first rule"
                    description="For example, match your electricity provider’s name to Utilities. Rules also apply when new transactions arrive."
                    action={<RuleDialog />}
                />
            )}
            <Notice>
                Rules run in creation order; the first match wins. Matching
                ignores capitalisation. A category you set directly on a
                transaction always takes priority.
            </Notice>
        </Workspace>
    );
}
function RuleDialog({ rule }: { rule?: TransactionRule }) {
    const checkboxId = useId();
    const save = useTransactionCommand();
    return (
        <EntryDialog
            title={rule ? "Edit rule" : "Add rule"}
            description="Choose a distinctive word or phrase in the merchant name or bank description."
            trigger={
                rule ? (
                    <Button
                        variant="ghost"
                        shape="square"
                        aria-label={`Edit ${rule.name}`}
                        icon={<IconPencil className="size-4" />}
                    />
                ) : undefined
            }
            onSubmit={(form, requestId) =>
                save({
                    action: "rule.save",
                    rule: {
                        id: rule?.id ?? requestId,
                        name: fieldText(form, "name"),
                        pattern: fieldText(form, "pattern"),
                        category: fieldText(form, "category"),
                        direction: fieldText(
                            form,
                            "direction",
                        ) as TransactionRule["direction"],
                        isTransfer: form.get("transfer") === "on",
                        enabled: form.get("enabled") === "on",
                    },
                })
            }
        >
            <Field
                label="Rule name"
                name="name"
                maxLength={120}
                defaultValue={rule?.name}
                required
            />
            <Field
                label="Merchant or description contains"
                name="pattern"
                minLength={2}
                maxLength={160}
                defaultValue={rule?.pattern}
                required
                placeholder="e.g. electricity provider"
            />
            <FormGrid>
                <Field
                    label="Category"
                    name="category"
                    maxLength={100}
                    defaultValue={rule?.category}
                    required
                />
                <SelectField
                    label="Applies to"
                    name="direction"
                    defaultValue={rule?.direction ?? "any"}
                >
                    <option value="any">Money in or out</option>
                    <option value="income">Money in</option>
                    <option value="expense">Money out</option>
                </SelectField>
            </FormGrid>
            <label
                htmlFor={`${checkboxId}-1`}
                className="flex items-center gap-2 text-sm"
            >
                <Checkbox
                    id={`${checkboxId}-1`}
                    name="transfer"
                    defaultChecked={rule?.isTransfer}
                />
                Mark matching transactions as transfers
            </label>
            <label
                htmlFor={`${checkboxId}-2`}
                className="flex items-center gap-2 text-sm"
            >
                <Checkbox
                    id={`${checkboxId}-2`}
                    name="enabled"
                    defaultChecked={rule?.enabled ?? true}
                />
                Rule is active
            </label>
        </EntryDialog>
    );
}
function DeleteRule({ rule }: { rule: TransactionRule }) {
    const save = useTransactionCommand();
    return (
        <EntryDialog
            title={`Delete ${rule.name}`}
            description="Transactions will return to their bank categories unless you have reviewed them or another rule matches."
            submitLabel="Delete rule"
            trigger={
                <Button
                    variant="ghost"
                    shape="square"
                    aria-label={`Delete ${rule.name}`}
                    icon={<IconTrash className="size-4" />}
                />
            }
            onSubmit={() => save({ action: "rule.delete", id: rule.id })}
        >
            <p className="text-sm">This removes the rule permanently.</p>
        </EntryDialog>
    );
}
