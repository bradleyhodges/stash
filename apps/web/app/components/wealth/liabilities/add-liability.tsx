"use client";

import { Button } from "@repo/design-system/components/kumo/components/button";
import { IconPlus } from "@tabler/icons-react";

import { useLiabilities } from "./liabilities-provider";
import { LoanDialog } from "./loan-dialog";

export function AddLiability() {
    const { query } = useLiabilities();

    return query.data ? (
        <LoanDialog
            accounts={query.data.accounts}
            noTriggerIcon
            customTrigger={
                <Button
                    variant="primary"
                    icon={<IconPlus className="size-4" />}
                >
                    Add liability
                </Button>
            }
        />
    ) : null;
}
