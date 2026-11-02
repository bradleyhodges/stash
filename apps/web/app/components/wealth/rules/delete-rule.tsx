"use client";

import { Button } from "@repo/design-system/components/kumo/components/button";
import { IconTrash } from "@tabler/icons-react";

import { useTransactionCommand } from "@/lib/transactions/client";
import type { TransactionRule } from "@/lib/transactions/types";

import { EntryDialog } from "../forms/entry-dialog";

export function DeleteRule({ rule }: { rule: TransactionRule }) {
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
