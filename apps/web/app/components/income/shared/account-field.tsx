"use client";

import { SelectSeparator } from "@repo/design-system/components/select";
import type { ReactElement } from "react";
import { useState } from "react";
import type { IncomeState } from "@/lib/income/types";
import { AccountSelectField } from "../../wealth/forms/account-select-field";

/** Limits payout account choices to the current income state. */
export const AccountField = ({
    state,
    value,
}: {
    state: IncomeState;
    value?: string | null;
}): ReactElement => {
    const [selected, setSelected] = useState(value ?? "");

    const accounts = [...state.accounts]
        // Sort the account by name
        .sort((a, b) => a.name.localeCompare(b.name))
        // Sort the account by bank name
        .sort(
            (a, b) =>
                a.institutionName?.localeCompare(b.institutionName ?? "") ?? 0,
        );

    return (
        <AccountSelectField
            accounts={accounts}
            label="Receiving bank account"
            name="linkedAccountId"
            value={selected}
            onValueChange={(value) => setSelected(value)}
            help="Use an account in the same currency. Matching rules can restrict receipts to this account."
        >
            <option value="">Any account / not linked</option>

            <SelectSeparator />

            {selected &&
                !state.accounts.some((account) => account.id === selected) && (
                    <option value={selected}>Current linked account</option>
                )}

            {accounts.map((account) => (
                <option
                    value={account.id}
                    key={`${account.connectionId}:${account.id}`}
                >
                    {account.name}

                    {/* · {account.currency}*/}
                </option>
            ))}
        </AccountSelectField>
    );
};
