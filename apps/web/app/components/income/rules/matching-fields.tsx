import type { ReactElement } from "react";
import type {
    IncomeReceipt,
    IncomeRule,
    IncomeRuleInput,
} from "@/lib/income/types";
import { Field } from "../../wealth/forms/field";
import { FormGrid } from "../../wealth/forms/form-layout";
import { SelectField } from "../../wealth/forms/select-field";

interface MatchingFieldsProps {
    provider: "bank" | "stripe";
    field: IncomeRuleInput["field"];
    rule?: IncomeRule;
    receipt?: IncomeReceipt;
    onProviderChange: (value: "bank" | "stripe") => void;
    onFieldChange: (value: IncomeRuleInput["field"]) => void;
}

/** Provides the matching fields supported by the selected receipt provider. */
export const MatchingFields = ({
    provider,
    field,
    rule,
    receipt,
    onProviderChange,
    onFieldChange,
}: MatchingFieldsProps): ReactElement => {
    return (
        <>
            {" "}
            <FormGrid>
                <SelectField
                    label="Receipt provider"
                    value={provider}
                    onValueChange={(value) => {
                        onProviderChange(value as "bank" | "stripe");
                    }}
                >
                    <option value="bank">Bank feed</option>

                    <option value="stripe">Stripe</option>
                </SelectField>

                <SelectField
                    label="Match on"
                    value={field}
                    onValueChange={(value) =>
                        onFieldChange(value as IncomeRuleInput["field"])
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
        </>
    );
};
