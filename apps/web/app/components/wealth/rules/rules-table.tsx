import { formatRuleConditions } from "@repo/database/transactions/rule-conditions";
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@repo/design-system/components/table";

import type {
    TransactionCategory,
    TransactionRule,
} from "@/lib/transactions/types";

import { Status } from "../shared/status";
import { DeleteRule } from "./delete-rule";
import { RuleDialog } from "./rule-dialog";

export function RulesTable({
    rules,
    categories,
}: {
    rules: TransactionRule[];
    categories: TransactionCategory[];
}) {
    return (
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
                {rules.map((rule) => (
                    <TableRow key={rule.id}>
                        <TableCell className="font-medium">
                            {rule.name}
                        </TableCell>
                        <TableCell>
                            <span className="wrap-break-word whitespace-normal">
                                {formatRuleConditions(rule)}
                            </span>
                            <div className="mt-1 text-sm text-kumo-subtle">
                                {rule.direction === "any"
                                    ? "Money in or out"
                                    : rule.direction}
                            </div>
                        </TableCell>
                        <TableCell>
                            {rule.isTransfer ? "Transfer" : rule.category}
                        </TableCell>
                        <TableCell>
                            <Status tone={rule.enabled ? "good" : "neutral"}>
                                {rule.enabled ? "Active" : "Paused"}
                            </Status>
                        </TableCell>
                        <TableCell>
                            <div className="flex justify-end gap-1">
                                <RuleDialog
                                    rule={rule}
                                    categories={categories}
                                />
                                <DeleteRule rule={rule} />
                            </div>
                        </TableCell>
                    </TableRow>
                ))}
            </TableBody>
        </Table>
    );
}
