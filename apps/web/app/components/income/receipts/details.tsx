"use client";

import {
    Collapsible,
    CollapsibleContent,
    CollapsibleTrigger,
} from "@repo/design-system/components/collapsible";
import { Button } from "@repo/design-system/components/kumo/components/button";
import type { ReactElement } from "react";
import { useIncomeCommand } from "@/lib/income/client";
import type { IncomeReceipt, IncomeState } from "@/lib/income/types";
import { dateLabel, money } from "@/lib/wealth/format";
import { EntryDialog } from "../../wealth/forms/entry-dialog";
import { IncomeRuleForm } from "../rules/form";
import { ReceiptAssignment } from "./assignment-dialog";

/** Shows source transaction context and offers assignment and matching-rule actions for a receipt. */
export const ReceiptDetails = ({
    row,
    state,
}: {
    row: IncomeReceipt;
    state: IncomeState;
}): ReactElement => {
    const save = useIncomeCommand();

    return (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(250px,0.8fr)]">
            <div className="min-w-0 space-y-3">
                <p className="font-medium wrap-break-word">
                    {row.description || "Receipt details"}
                </p>

                <dl className="grid gap-3 text-sm sm:grid-cols-2">
                    <div>
                        <dt className="text-kumo-subtle">Fees</dt>

                        <dd className="mt-1 tabular-nums">
                            {row.fee === null
                                ? "Not supplied"
                                : money(row.fee, row.currency)}
                        </dd>
                    </div>

                    <div>
                        <dt className="text-kumo-subtle">Last observed</dt>

                        <dd className="mt-1">{dateLabel(row.observedAt)}</dd>
                    </div>

                    {row.customerId && (
                        <div>
                            <dt className="text-kumo-subtle">
                                Stripe customer
                            </dt>

                            <dd className="mt-1 font-mono break-all">
                                {row.customerId}
                            </dd>
                        </div>
                    )}

                    <div>
                        <dt className="text-kumo-subtle">
                            Transaction reference
                        </dt>

                        <dd className="mt-1 font-mono break-all">
                            {row.source.transactionId}
                        </dd>
                    </div>
                </dl>

                {Object.keys(row.metadata).length > 0 && (
                    <Collapsible>
                        <CollapsibleTrigger className="min-h-10 w-full cursor-pointer text-left text-sm text-kumo-link">
                            Payment metadata
                        </CollapsibleTrigger>

                        <CollapsibleContent keepMounted>
                            <dl className="mt-3 space-y-2 text-sm">
                                {Object.entries(row.metadata).map(
                                    ([key, value]) => (
                                        <div
                                            key={key}
                                            className="grid grid-cols-2 gap-3"
                                        >
                                            <dt className="wrap-break-word text-kumo-subtle">
                                                {key}
                                            </dt>

                                            <dd className="wrap-break-word">
                                                {value}
                                            </dd>
                                        </div>
                                    ),
                                )}
                            </dl>
                        </CollapsibleContent>
                    </Collapsible>
                )}
            </div>

            <div className="space-y-3 border-kumo-line lg:border-l lg:pl-5">
                <h3 className="font-medium">Connect this payment</h3>

                <p className="text-sm leading-5 text-kumo-subtle">
                    {row.classification === "ambiguous"
                        ? "Several matching rules apply. Assign the correct source to resolve this receipt, or refine your rules for future payments."
                        : "Assign an income source for this receipt, or create a rule to recognise similar payments automatically."}
                </p>

                <div className="flex flex-wrap gap-2">
                    <ReceiptAssignment state={state} receipt={row} />

                    <IncomeRuleForm state={state} receipt={row} />

                    {["manual", "ignored", "transfer"].includes(
                        row.classification,
                    ) && (
                        <EntryDialog
                            title="Restore automatic matching"
                            description="Remove your manual attribution so the current matching rules can apply again."
                            trigger={
                                <Button variant="ghost">
                                    Reset assignment
                                </Button>
                            }
                            onSubmit={(_, requestId) =>
                                save({
                                    action: "receipt.clear",
                                    source: row.source,
                                    requestId,
                                })
                            }
                        >
                            <p className="text-sm">{row.description}</p>
                        </EntryDialog>
                    )}
                </div>
            </div>
        </div>
    );
};
