import { Field } from "../../wealth/forms/field";
import { FormGrid } from "../../wealth/forms/form-layout";
import { OptionalFields } from "../../wealth/forms/optional-fields";
import { ToggleRow } from "../shared/toggle-row";
import type { ProviderFieldsProps } from "./provider-types";

export function EmailProviderFields({
    state,
    settings,
    onChange,
    credentials,
    onCredentialChange,
}: ProviderFieldsProps) {
    return (
        <>
            <FormGrid>
                <Field
                    label="Sender email"
                    name="emailFrom"
                    type="email"
                    value={settings.emailFrom}
                    onChange={(event) =>
                        onChange({ emailFrom: event.target.value })
                    }
                    hint="Use an address on a domain verified in Resend."
                />
                <Field
                    label="Resend API key"
                    name="resendToken"
                    type="password"
                    autoComplete="off"
                    value={credentials.resend}
                    onChange={(event) =>
                        onCredentialChange({ resend: event.target.value })
                    }
                    placeholder={
                        state.credentials.resend
                            ? "Configured — leave blank to keep"
                            : "re_…"
                    }
                    disabled={!state.encryptionReady}
                    help="Saved keys are write-only. An existing RESEND_TOKEN environment variable is used when no key is saved here."
                />
            </FormGrid>
            <OptionalFields
                title="Remove saved email credentials"
                description="Remove the stored key without exposing its value."
            >
                <ToggleRow
                    label="Remove saved Resend key"
                    description="The environment key, if configured, will still be available."
                    checked={credentials.clearResend}
                    onChange={(clearResend) =>
                        onCredentialChange({ clearResend })
                    }
                />
            </OptionalFields>
        </>
    );
}
