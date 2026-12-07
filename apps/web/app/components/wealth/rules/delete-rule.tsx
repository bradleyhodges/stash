"use client";

import { Button } from "@repo/design-system/components/button";
import { IconTrash } from "@tabler/icons-react";
import type { JSX } from "react";
import { useTransactionCommand } from "@/lib/transactions/client";
import type { TransactionRule } from "@/lib/transactions/types";
import { EntryDialog } from "../forms/entry-dialog";

export const DeleteRule = ({
    rule,
}: {
    rule: TransactionRule;
}): JSX.Element => {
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
};
