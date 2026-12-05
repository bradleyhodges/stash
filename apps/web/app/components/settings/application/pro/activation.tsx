import { Button } from "@repo/design-system/components/kumo/components/button";
import { proActivationTransportMessage } from "@repo/setup/license";
import { type ReactElement, useState } from "react";
import { ServiceRequestError } from "@/lib/instance-services/errors";
import { useSecureOrigin } from "@/lib/setup/use-secure-origin";
import { Field } from "../../../wealth/forms/field";
import { ConfigSubsectionHeader } from "../config-section";

export const ProActivation = ({
    busy,
    activate,
}: {
    busy: boolean;
    activate: (key: string, replacePending?: boolean) => Promise<void>;
}): ReactElement => {
    const [key, setKey] = useState("");
    const [replacePending, setReplacePending] = useState(false);
    const [invalid, setInvalid] = useState(false);
    const secureOrigin = useSecureOrigin();

    /**
     * Validates the current product key before requesting activation.
     *
     * @param replace - Whether the administrator confirmed replacement of a pending activation.
     */
    const submit = async (replace: boolean = false): Promise<void> => {
        if (busy) return;
        if (
            !/^(?:[a-zA-Z0-9]{25}|[a-zA-Z0-9]{5}(?:-[a-zA-Z0-9]{5}){4})$/.test(
                key.trim(),
            )
        ) {
            setInvalid(true);

            return;
        }
        setInvalid(false);
        try {
            await activate(key.trim(), replace);
            setKey("");
            setReplacePending(false);
        } catch (cause) {
            setReplacePending(
                cause instanceof ServiceRequestError &&
                    cause.serviceCode === "activation_pending",
            );
        }
    };

    if (!secureOrigin)
        return (
            <p role="alert" className="text-sm">
                {proActivationTransportMessage}
            </p>
        );

    return (
        <>
            <ConfigSubsectionHeader title="Activate this instance" />

            <form
                className="max-w-xl space-y-4"
                onSubmit={(event) => {
                    event.preventDefault();
                    void submit();
                }}
            >
                <Field
                    label="Stash Pro product key"
                    name="productKey"
                    type="password"
                    autoComplete="off"
                    spellCheck={false}
                    value={key}
                    disabled={busy}
                    maxLength={29}
                    onValueChange={(value) => {
                        setKey(value);
                        setReplacePending(false);
                        setInvalid(false);
                    }}
                    hint="Enter your 25-character product key, with or without hyphens. It is sent only when you activate and is never saved in your browser."
                />

                {invalid && (
                    <p
                        role="alert"
                        className="text-sm text-red-700 dark:text-red-400"
                    >
                        Enter a 25-character product key, with or without
                        hyphens.
                    </p>
                )}

                <Button
                    type="submit"
                    variant="primary"
                    loading={busy}
                    disabled={busy || !key.trim() || replacePending}
                >
                    Activate Stash Pro
                </Button>
            </form>

            {replacePending && (
                <div className="mt-4 max-w-xl space-y-3 rounded-lg border border-kumo-line p-4">
                    <p className="text-sm">
                        A different activation is pending. Replacing an
                        activation already accepted by the service may require
                        revoking or reissuing its product key. Your currently
                        confirmed features remain until a replacement is
                        confirmed.
                    </p>

                    <div className="flex flex-wrap gap-2">
                        <Button
                            variant="secondary"
                            disabled={busy}
                            onClick={() => {
                                void submit(true);
                            }}
                        >
                            Replace pending activation
                        </Button>

                        <Button
                            variant="ghost"
                            disabled={busy}
                            onClick={() => setReplacePending(false)}
                        >
                            Keep pending activation
                        </Button>
                    </div>
                </div>
            )}
        </>
    );
};
