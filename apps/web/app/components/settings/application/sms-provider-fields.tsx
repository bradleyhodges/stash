import { Field } from "../../wealth/forms/field";
import { FormGrid } from "../../wealth/forms/form-layout";
import { OptionalFields } from "../../wealth/forms/optional-fields";
import { ToggleRow } from "../shared/toggle-row";
import type { ProviderFieldsProps } from "./provider-types";

export function SmsProviderFields({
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
                    label="Account SID"
                    name="twilioAccountSid"
                    value={settings.twilioAccountSid}
                    onChange={(event) =>
                        onChange({ twilioAccountSid: event.target.value })
                    }
                    placeholder="AC…"
                />
                <Field
                    label="Sending number"
                    name="twilioFrom"
                    type="tel"
                    value={settings.twilioFrom}
                    onChange={(event) =>
                        onChange({ twilioFrom: event.target.value })
                    }
                    placeholder="+61…"
                    hint="An SMS-capable number owned by your Twilio account."
                />
                <Field
                    label="Auth token"
                    name="twilioAuthToken"
                    type="password"
                    autoComplete="off"
                    value={credentials.twilio}
                    onChange={(event) =>
                        onCredentialChange({ twilio: event.target.value })
                    }
                    disabled={!state.encryptionReady}
                    placeholder={
                        state.credentials.twilio
                            ? "Configured — leave blank to keep"
                            : "Twilio auth token"
                    }
                />
            </FormGrid>
            <OptionalFields
                title="Remove saved SMS credentials"
                description="Remove the stored token without exposing its value."
            >
                <ToggleRow
                    label="Remove saved Twilio token"
                    description="Turn off SMS before removing its credentials."
                    checked={credentials.clearTwilio}
                    onChange={(clearTwilio) =>
                        onCredentialChange({ clearTwilio })
                    }
                />
            </OptionalFields>
        </>
    );
}
