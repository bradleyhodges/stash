"use client";

import { Button } from "@repo/design-system/components/kumo/components/button";
import type { ReactElement } from "react";
import { useIncomeChoices, useIncomeCommand } from "@/lib/income/client";
import type { IncomeReceipt, IncomeState } from "@/lib/income/types";
import { EntryDialog } from "../../wealth/forms/entry-dialog";
import { fieldText } from "../../wealth/forms/values";
import { MoreIncomeChoices } from "../shared/choices";
import { readTarget } from "../shared/target";
import { TargetField } from "../shared/target-field";

/** Assigns a single receipt to the selected income source. */
export const ReceiptAssignment = ({
    state: initialState,
    receipt,
}: {
    state: IncomeState;
    receipt: IncomeReceipt;
}): ReactElement => {
    const choices = useIncomeChoices(initialState);
    const state = choices.state;
    const save = useIncomeCommand();

    return (
        <EntryDialog
            title="Attribute receipt"
            description="Your choice takes precedence over automatic matching. This changes the attribution in Stash; the original transaction stays intact."
            trigger={
                <Button variant="secondary">
                    {receipt.classification === "ambiguous" ? "Resolve" : "Tag"}
                </Button>
            }
            onSubmit={(form, requestId) =>
                save({
                    action: "receipt.assign",
                    source: receipt.source,
                    target: readTarget(fieldText(form, "target")),
                    requestId,
                })
            }
        >
            <p className="text-sm">{receipt.description}</p>

            <TargetField
                state={state}
                target={receipt.target}
                targetName={receipt.targetName}
                manual
            />

            <MoreIncomeChoices choices={choices} />
        </EntryDialog>
    );
};
