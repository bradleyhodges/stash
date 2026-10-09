"use client";
import { Checkbox } from "@repo/design-system/components/checkbox";
import { Button } from "@repo/design-system/components/kumo/components/button";
import { useId, useState } from "react";
import { useIncomeChoices, useIncomeCommand } from "@/lib/income/client";
import type {
    IncomeReceipt,
    IncomeRule,
    IncomeRuleInput,
    IncomeState,
    IncomeTarget,
} from "@/lib/income/types";
import {
    EntryDialog,
    Field,
    FormGrid,
    fieldText,
    SelectField,
} from "../wealth/form";
import { MoreIncomeChoices } from "./choices";
import { optionalText } from "./employment-form";

export function targetValue(target?: IncomeTarget | null) {
    return target
        ? "id" in target
            ? `${target.type}:${target.id}`
            : target.type
        : "";
}
export function readTarget(value: string): IncomeTarget {
    if (value === "transfer" || value === "ignore") return { type: value };
    const [type, ...parts] = value.split(":");
    if ((type !== "employment" && type !== "rental") || !parts.length)
        throw new Error("Choose an income source.");
    return { type, id: parts.join(":") };
}
export function TargetField({
    state,
    target,
    targetName,
    manual = false,
}: {
    state: IncomeState;
    target?: IncomeTarget | null;
    targetName?: string | null;
    manual?: boolean;
}) {
    const [selected, setSelected] = useState(targetValue(target));
    return (
        <SelectField
            label="Attribute to"
            name="target"
            required
            value={selected}
            onValueChange={(value) => setSelected(value)}
        >
            <option value="" disabled>
                Choose an income source
            </option>
            {target &&
                "id" in target &&
                !(
                    target.type === "employment"
                        ? state.employments
                        : state.rentals
                ).some((row) => row.id === target.id) && (
                    <option value={targetValue(target)}>
                        {targetName || "Current income source"}
                    </option>
                )}
            <optgroup label="Employment">
                {state.employments.map((row) => (
                    <option key={row.id} value={`employment:${row.id}`}>
                        {row.employerName ?? "Employment"}
                    </option>
                ))}
            </optgroup>
            <optgroup label="Rental income">
                {state.rentals.map((row) => (
                    <option key={row.id} value={`rental:${row.id}`}>
                        {row.name} · {row.propertyName}
                    </option>
                ))}
            </optgroup>
            <option value="transfer">Transfer — exclude from income</option>
            {manual && <option value="ignore">Ignore this receipt</option>}
        </SelectField>
    );
}

export function IncomeRuleForm({
    state: initialState,
    rule,
    receipt,
}: {
    state: IncomeState;
    rule?: IncomeRule;
    receipt?: IncomeReceipt;
}) {
    const checkboxId = useId();
    const choices = useIncomeChoices(initialState);
    const state = choices.state;
    const [provider, setProvider] = useState<"bank" | "stripe">(
        rule?.provider ?? receipt?.source.provider ?? "bank",
    );
    const [field, setField] = useState<IncomeRuleInput["field"]>(
        rule?.field ?? (receipt?.customerId ? "customerId" : "description"),
    );
    const save = useIncomeCommand();
    const [selectedConnection, setSelectedConnection] = useState(
        (rule?.provider === provider ? rule.connectionId : null) ??
            (receipt?.source.provider === provider
                ? receipt.source.connectionId
                : null),
    );
    const [selectedAccount, setSelectedAccount] = useState(
        provider === "bank"
            ? ((rule?.provider === "bank" ? rule.accountId : null) ??
                  (receipt?.source.provider === "bank"
                      ? receipt.source.accountId
                      : null))
            : null,
    );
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
            <FormGrid>
                <SelectField
                    label="Receipt provider"
                    value={provider}
                    onValueChange={(value) => {
                        const next = value as "bank" | "stripe";
                        setProvider(next);
                        setSelectedConnection(null);
                        setSelectedAccount(null);
                        if (next === "bank") setField("description");
                    }}
                >
                    <option value="bank">Bank feed</option>
                    <option value="stripe">Stripe</option>
                </SelectField>
                <SelectField
                    label="Match on"
                    value={field}
                    onValueChange={(value) =>
                        setField(value as IncomeRuleInput["field"])
                    }
                >
                    <option value="description">Description</option>
                    {provider === "stripe" && (
                        <>
                            <option value="customerId">
                                Stripe customer ID
                            </option>
                            <option value="metadata">Stripe metadata</option>
                        </>
                    )}
                </SelectField>
            </FormGrid>
            {field === "metadata" && (
                <Field
                    name="metadataKey"
                    label="Metadata key"
                    maxLength={40}
                    required
                    defaultValue={rule?.metadataKey ?? ""}
                    placeholder="property_id"
                />
            )}
            <FormGrid>
                <SelectField
                    key={`comparison:${field}`}
                    label="Comparison"
                    name="match"
                    disabled={field === "customerId"}
                    defaultValue={
                        (field === "customerId" ? "exact" : rule?.match) ??
                        (field === "description" ? "contains" : "exact")
                    }
                >
                    <option value="contains">Contains</option>
                    <option value="exact">Equals</option>
                </SelectField>
                <Field
                    key={`pattern:${field}`}
                    name="pattern"
                    label="Value to match"
                    required
                    minLength={1}
                    maxLength={200}
                    hint={
                        field === "description"
                            ? "Description matching ignores letter case."
                            : "Customer IDs and metadata values are case-sensitive."
                    }
                    defaultValue={
                        rule?.pattern ??
                        (field === "customerId"
                            ? (receipt?.customerId ?? "")
                            : field === "description"
                              ? (receipt?.description ?? "").slice(0, 200)
                              : "")
                    }
                />
            </FormGrid>
            <SelectField
                key={provider}
                label="Connection"
                name="connectionId"
                value={selectedConnection ?? ""}
                onValueChange={(value) => {
                    setSelectedConnection(value || null);
                    setSelectedAccount(null);
                }}
            >
                <option value="">
                    Any {provider === "stripe" ? "Stripe" : "bank"} connection
                </option>
                {selectedConnection &&
                    !(provider === "stripe"
                        ? state.stripeConnections.some(
                              (row) => row.id === selectedConnection,
                          )
                        : state.accounts.some(
                              (row) => row.connectionId === selectedConnection,
                          )) && (
                        <option value={selectedConnection}>
                            Current connection
                        </option>
                    )}
                {provider === "stripe"
                    ? state.stripeConnections.map((row) => (
                          <option key={row.id} value={row.id}>
                              {row.name}
                              {row.livemode ? "" : " (test)"}
                          </option>
                      ))
                    : [
                          ...new Map(
                              state.accounts.map((row) => [
                                  row.connectionId,
                                  row,
                              ]),
                          ).values(),
                      ].map((row) => (
                          <option
                              key={row.connectionId}
                              value={row.connectionId}
                          >
                              {row.name} connection
                          </option>
                      ))}
            </SelectField>
            {provider === "bank" && (
                <SelectField
                    label="Bank account"
                    name="accountId"
                    value={selectedAccount ?? ""}
                    onValueChange={(value) => setSelectedAccount(value || null)}
                >
                    <option value="">Any account</option>
                    {selectedAccount &&
                        !state.accounts.some(
                            (row) => row.id === selectedAccount,
                        ) && (
                            <option value={selectedAccount}>
                                {receipt?.accountName || "Current bank account"}
                            </option>
                        )}
                    {state.accounts
                        .filter(
                            (row) =>
                                !selectedConnection ||
                                row.connectionId === selectedConnection,
                        )
                        .map((row) => (
                            <option
                                key={`${row.connectionId}:${row.id}`}
                                value={row.id}
                            >
                                {row.name}
                            </option>
                        ))}
                </SelectField>
            )}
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
}

export function ReceiptAssignment({
    state: initialState,
    receipt,
}: {
    state: IncomeState;
    receipt: IncomeReceipt;
}) {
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
}
