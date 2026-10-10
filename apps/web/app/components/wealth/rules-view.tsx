"use client";
import { formatRuleConditions } from "@repo/database/transactions/rule-conditions";
import { Button } from "@repo/design-system/components/kumo/components/button";
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@repo/design-system/components/table";
import { IconTrash } from "@tabler/icons-react";
import {
    useTransactionCommand,
    useTransactions,
} from "@/lib/transactions/client";
import type { TransactionRule } from "@/lib/transactions/types";
import { EntryDialog } from "./form";
import { RuleDialog } from "./rule-dialog";
import { EmptyState, LoadState, Notice, Status, Workspace } from "./workspace";

export function RulesView() {
    const query = useTransactions();
    return (
        <Workspace
            refined
            title="Transaction rules"
            actions={
                query.data ? (
                    <RuleDialog categories={query.data.categories} />
                ) : undefined
            }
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
                            <TableHead>Matching conditions</TableHead>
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
                                    <span className="whitespace-normal break-words">
                                        {formatRuleConditions(rule)}
                                    </span>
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
                                        <RuleDialog
                                            rule={rule}
                                            categories={query.data.categories}
                                        />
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
                    action={<RuleDialog categories={query.data.categories} />}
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
