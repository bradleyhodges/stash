"use client";

import { Checkbox } from "@repo/design-system/components/checkbox";
import { Button } from "@repo/design-system/components/kumo/components/button";
import type { ReactElement } from "react";
import { useId, useState } from "react";
import { useIncomeChoices, useIncomeCommand } from "@/lib/income/client";
import type {
    IncomeReceipt,
    IncomeRule,
    IncomeRuleInput,
    IncomeState,
} from "@/lib/income/types";
import { EntryDialog } from "../../wealth/forms/entry-dialog";
import { Field } from "../../wealth/forms/field";
import { fieldText } from "../../wealth/forms/values";
import { MoreIncomeChoices } from "../shared/choices";
import { readTarget } from "../shared/target";
import { TargetField } from "../shared/target-field";
import { optionalText } from "../shared/values";
import { ConnectionFields } from "./connection-fields";
import { MatchingFields } from "./matching-fields";

/** Builds an attribution rule around an existing rule or the receipt that seeded it. */
export const IncomeRuleForm = ({
    state: initialState,
    rule,
    receipt,
}: {
    state: IncomeState;
    rule?: IncomeRule;
    receipt?: IncomeReceipt;
}): ReactElement => {
    const checkboxId = useId();
    const choices = useIncomeChoices(initialState);
    const state = choices.state;
    const defaults = incomeRuleDefaults(rule, receipt);
    const [provider, setProvider] = useState(defaults.provider);
    const [field, setField] = useState<IncomeRuleInput["field"]>(
        defaults.field,
    );
    const save = useIncomeCommand();
    const [selectedConnection, setSelectedConnection] = useState(
        defaults.connection,
    );
    const [selectedAccount, setSelectedAccount] = useState(defaults.account);

    return (
        <EntryDialog
            title={rule ? "Edit income rule" : "Add income rule"}
            onOpen={() => {
                setProvider(
                    rule?.provider ?? receipt?.source.provider ?? "bank",
                );
                setField(
                    rule?.field ??
                        (receipt?.customerId ? "customerId" : "description"),
                );
                setSelectedConnection(
                    rule?.connectionId ?? receipt?.source.connectionId ?? null,
                );
                setSelectedAccount(
                    rule?.accountId ??
                        (receipt?.source.provider === "bank"
                            ? receipt.source.accountId
                            : null),
                );
            }}
            description="Rules apply to cached receipts automatically. When several rules match, Stash asks you to choose the right source."
            trigger={
                rule || receipt ? (
                    <Button variant="ghost">
                        {rule ? "Edit" : "Create rule"}
                    </Button>
                ) : (
                    <Button variant="secondary">Add rule</Button>
                )
            }
            onSubmit={async (form, requestId) => {
                const target = readTarget(fieldText(form, "target"));
                if (target.type === "ignore")
                    throw new Error("Rules cannot ignore receipts.");
                const input: IncomeRuleInput = {
                    name: fieldText(form, "name"),
                    provider,
                    field,
                    metadataKey:
                        field === "metadata"
                            ? optionalText(form, "metadataKey")
                            : null,
                    match:
                        field === "customerId"
                            ? "exact"
                            : (fieldText(form, "match") as
                                  | "exact"
                                  | "contains"),
                    pattern: fieldText(form, "pattern"),
                    connectionId: optionalText(form, "connectionId"),
                    accountId:
                        provider === "bank"
                            ? optionalText(form, "accountId")
                            : null,
                    target,
                    enabled: form.get("enabled") === "on",
                };
                await save(
                    rule
                        ? {
                              action: "rule.update",
                              id: rule.id,
                              rule: input,
                              requestId,
                          }
                        : { action: "rule.create", rule: input, requestId },
                );
            }}
        >
            <Field
                name="name"
                label="Rule name"
                required
                maxLength={160}
                defaultValue={
                    rule?.name ??
                    (receipt
                        ? `Match ${receipt.description.slice(0, 100)}`
                        : "")
                }
            />

            <MatchingFields
                provider={provider}
                field={field}
                rule={rule}
                receipt={receipt}
                onFieldChange={setField}
                onProviderChange={(next) => {
                    setProvider(next);
                    setSelectedConnection(null);
                    setSelectedAccount(null);
                    if (next === "bank") setField("description");
                }}
            />

            <ConnectionFields
                state={state}
                receipt={receipt}
                provider={provider}
                selectedConnection={selectedConnection}
                selectedAccount={selectedAccount}
                onConnectionChange={(value) => {
                    setSelectedConnection(value);
                    setSelectedAccount(null);
                }}
                onAccountChange={setSelectedAccount}
            />

            <TargetField
                state={state}
                target={rule?.target ?? receipt?.target}
                targetName={receipt?.targetName}
            />

            <MoreIncomeChoices choices={choices} />

            <label
                htmlFor={`${checkboxId}-1`}
                className="flex items-center gap-2 text-sm"
            >
                <Checkbox
                    id={`${checkboxId}-1`}
                    name="enabled"
                    defaultChecked={rule?.enabled ?? true}
                />
                Apply this rule automatically
            </label>
        </EntryDialog>
    );
};

interface IncomeRuleDefaults {
    provider: IncomeRule["provider"];
    field: IncomeRule["field"];
    connection: string | null;
    account: string | null;
}

/**
 * Derives compatible rule defaults from an existing rule or the receipt that seeded it.
 *
 * @param rule - The saved rule, when editing.
 * @param receipt - The receipt used to start a new rule, when available.
 *
 * @returns The initial provider, field and valid connection and account selections.
 */
const incomeRuleDefaults = (
    rule: IncomeRule | undefined,
    receipt: IncomeReceipt | undefined,
): IncomeRuleDefaults => {
    const provider = rule?.provider ?? receipt?.source.provider ?? "bank";
    const field =
        rule?.field ?? (receipt?.customerId ? "customerId" : "description");

    // Keep the connection aligned with the selected provider and offer account scope for bank rules
    const connection =
        (rule?.provider === provider ? rule.connectionId : null) ??
        (receipt?.source.provider === provider
            ? receipt.source.connectionId
            : null);
    const account =
        provider === "bank"
            ? ((rule?.provider === "bank" ? rule.accountId : null) ??
              (receipt?.source.provider === "bank"
                  ? receipt.source.accountId
                  : null))
            : null;

    return { provider, field, connection, account };
};
