import { Button } from "@repo/design-system/components/kumo/components/button";
import { Field } from "../../wealth/forms/field";
import { FormGrid } from "../../wealth/forms/form-layout";
import type { SettingsAction } from "../shared/use-settings-action";
import type { ProviderFieldsProps } from "./provider-types";

export function PushProviderFields({
    state,
    settings,
    onChange,
    busy,
    action,
}: Pick<ProviderFieldsProps, "state" | "settings" | "onChange"> & {
    busy: boolean;
    action: SettingsAction;
}) {
    return (
        <FormGrid>
            <Field
                label="Contact email (VAPID)"
                name="vapidSubject"
                value={settings.vapidSubject}
                onChange={(event) =>
                    onChange({ vapidSubject: event.target.value })
                }
                placeholder="mailto:admin@example.com"
                hint="Push services use this to contact the application operator."
            />
            <div className="space-y-2">
                <p className="font-medium text-sm">Push signing keys</p>
                <p className="text-kumo-subtle text-sm leading-5">
                    {state.credentials.push
                        ? "Keys are configured. Keeping the same pair preserves existing browser subscriptions."
                        : "Generate a signing pair once before enabling browser notifications. The private key stays encrypted on the server."}
                </p>
                <Button
                    type="button"
                    variant="secondary"
                    disabled={
                        state.credentials.push || busy || !state.encryptionReady
                    }
                    onClick={() =>
                        action(
                            { action: "generate_push_keys" },
                            "Push signing keys generated.",
                        )
                    }
                >
                    {state.credentials.push
                        ? "Keys configured"
                        : "Generate push keys"}
                </Button>
            </div>
        </FormGrid>
    );
}
