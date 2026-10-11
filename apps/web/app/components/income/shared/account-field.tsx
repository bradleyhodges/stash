"use client";
import { useState } from "react";
import type { IncomeState } from "@/lib/income/types";
import { SelectField } from "../../wealth/forms/select-field";
export function AccountField({
    state,
    value,
}: {
    state: IncomeState;
    value?: string | null;
}) {
    const [selected, setSelected] = useState(value ?? "");
    return (
        <SelectField
            label="Receiving bank account"
            name="linkedAccountId"
            value={selected}
            onValueChange={(value) => setSelected(value)}
            help="Use an account in the same currency. Matching rules can restrict receipts to this account."
        >
            <option value="">Any account / not linked</option>
            {selected &&
                !state.accounts.some((account) => account.id === selected) && (
                    <option value={selected}>Current linked account</option>
                )}
            {state.accounts.map((account) => (
                <option
                    value={account.id}
                    key={`${account.connectionId}:${account.id}`}
                >
                    {account.name} · {account.currency}
                </option>
            ))}
        </SelectField>
    );
}
