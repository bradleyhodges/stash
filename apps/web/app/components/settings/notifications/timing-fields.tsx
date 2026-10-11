import type { NotificationPreferences } from "@repo/notifications/schemas";
import { Field } from "../../wealth/forms/field";
import { FormGrid } from "../../wealth/forms/form-layout";
import { NumberField } from "../../wealth/forms/number-field";

export function TimingFields({
    preferences,
    onChange,
}: {
    preferences: NotificationPreferences;
    onChange: (patch: Partial<NotificationPreferences>) => void;
}) {
    return (
        <FormGrid>
            <Field
                label="Delivery time zone"
                value={preferences.timezone}
                onChange={(event) => onChange({ timezone: event.target.value })}
                hint="For example, Australia/Perth"
            />
            <NumberField
                label="Large purchase threshold"
                prefix="$"
                min="1"
                max="10000000"
                decimals={0}
                required
                value={preferences.largePurchaseAmount}
                onInput={(event) =>
                    onChange({
                        largePurchaseAmount: Number(
                            event.currentTarget.value.replaceAll(",", ""),
                        ),
                    })
                }
            />
            <NumberField
                decimals={0}
                label="Bill reminder lead time"
                suffix="days"
                min="0"
                max="14"
                required
                value={preferences.billLeadDays}
                onInput={(event) =>
                    onChange({
                        billLeadDays: Number(
                            event.currentTarget.value.replaceAll(",", ""),
                        ),
                    })
                }
            />
        </FormGrid>
    );
}
