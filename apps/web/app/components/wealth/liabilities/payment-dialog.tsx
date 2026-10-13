"use client";

import { Button } from "@repo/design-system/components/kumo/components/button";
import {
    Tooltip,
    TooltipContent,
    TooltipTrigger,
} from "@repo/design-system/components/tooltip";
import { IconReceipt } from "@tabler/icons-react";
import { useWealthCommand } from "@/lib/wealth/client";
import { money } from "@/lib/wealth/format";
import type { Liability } from "@/lib/wealth/types";
import { EntryDialog } from "../forms/entry-dialog";
import { Field } from "../forms/field";
import { FormGrid } from "../forms/form-layout";
import { MoneyField } from "../forms/number-field";
import { fieldNumber, fieldText, today } from "../forms/values";

export function PaymentDialog({ loan }: { loan: Liability }) {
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
