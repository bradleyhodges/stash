import {
    createDialogHandle,
    DialogTrigger,
} from "@repo/design-system/components/dialog";
import { Button } from "@repo/design-system/components/kumo/components/button";
import {
    licenseKeySchema,
    proActivationTransportMessage,
} from "@repo/setup/license";
import { IconChevronDown, IconHelpCircle, IconKey } from "@tabler/icons-react";
import { type ReactElement, useId, useRef, useState } from "react";
import {
    ServiceRequestError,
    serviceMessage,
} from "@/lib/instance-services/errors";
import { useSecureOrigin } from "@/lib/setup/use-secure-origin";
import {
    EntryDialog,
    type EntryDialogControl,
} from "../../../wealth/forms/entry-dialog";
import { TextLink } from "../../../wealth/shared/text-link";
import { SegmentedStashProductKeyField } from "../config-field/stash-product-key";

const KEYS_URL = "https://usestash.net/account/instances";

export type ActivationFormProps = {
    busy: boolean;
    activate: (productKey: string, replacePending: boolean) => Promise<void>;
};

type ActivationProps = ActivationFormProps & {
    configured: boolean;
    trigger?: ReactElement;
};

/** Unmount the credential field when closed so a hidden draft never survives dismissal. */
export const ProActivation = ({
    trigger,
    configured,
    busy,
    activate,
}: ActivationProps): ReactElement => {
    const secure = useSecureOrigin();
    const [activationDialog] = useState(() => createDialogHandle());
    const actionTrigger = useRef<HTMLButtonElement>(null);

    if (!secure)
        return (
            <p role="alert" className="text-sm">
                {proActivationTransportMessage}
            </p>
        );

    return (
        <>
            <DialogTrigger
                handle={activationDialog}
                ref={actionTrigger}
                disabled={busy}
                render={
                    trigger ?? (
                        <Button className="w-full" variant="secondary">
                            <IconKey
                                className="size-5 shrink-0"
                                aria-hidden="true"
                            />

                            <span className="flex flex-1 flex-wrap items-center justify-between gap-x-4 gap-y-1">
                                <span>
                                    {configured
                                        ? "Use a different product key"
                                        : "Already have a product key?"}
                                </span>

                                <span className="text-kumo-link">
                                    {configured
                                        ? "Change key"
                                        : "Activate Stash Pro"}
                                </span>
                            </span>

                            <IconChevronDown
                                className="size-4 shrink-0 group-aria-expanded:rotate-180"
                                aria-hidden="true"
                            />
                        </Button>
                    )
                }
            />

            <ActivationForm
                busy={busy}
                activate={activate}
                handle={activationDialog}
                finalFocus={actionTrigger}
            />
        </>
    );
};

type Feedback =
    | { kind: "error" | "success"; message: string }
    | { kind: "replace" };

/** Keep replacement consent specific to the current key and clear it on every edit. */
const ActivationForm = ({
    busy,
    activate,
    onClose,
    ...dialogControl
}: ActivationFormProps & EntryDialogControl): ReactElement => {
    const errorId = useId();
    const [key, setKey] = useState("");
    const [feedback, setFeedback] = useState<Feedback | null>(null);
    const replacing = feedback?.kind === "replace";

    /**
     * Submit once, preserving a masked draft on recoverable errors.
     *
     * @param replace - Whether the administrator selected the replacement action.
     *
     * @returns Whether activation succeeded and the dialog can close.
     */
    const submit = async (replace: boolean): Promise<boolean> => {
        if (busy || replace !== replacing) return false;

        // Use the same key format as setup before requesting an encryption recipient
        const parsed = licenseKeySchema.safeParse(key.trim());
        if (!parsed.success) {
            setFeedback({
                kind: "error",
                message:
                    "Enter a 25-character product key, with or without hyphens.",
            });

            return false;
        }

        setFeedback(null);

        try {
            // Discard the credential immediately after successful activation
            await activate(parsed.data, replace);
            setKey("");
            setFeedback({
                kind: "success",
                message: "Stash Pro activation confirmed.",
            });

            return true;
        } catch (cause) {
            // Only an explicit conflict may expose the replacement action
            if (
                cause instanceof ServiceRequestError &&
                cause.serviceCode === "activation_pending"
            ) {
                setFeedback({ kind: "replace" });

                return false;
            }

            setFeedback({
                kind: "error",
                message: serviceMessage(
                    cause,
                    "Stash couldn't confirm activation. Refresh the status before trying the same key again.",
                ),
            });

            // Keep the dialog open so the administrator can retry the masked draft
            return false;
        }
    };

    return (
        <EntryDialog
            {...dialogControl}
            title="Stash Pro instance activation"
            trigger={
                <Button
                    variant="ghost"
                    shape="square"
                    aria-label="Enter Stash Pro product key"
                    icon={<IconKey className="size-4" />}
                />
            }
            onSubmit={() => submit(false)}
            onClose={() => {
                setKey("");
                setFeedback(null);
                onClose?.();
            }}
            className="space-y-4"
            footerAside={
                <TextLink
                    href={KEYS_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-1"
                >
                    <IconHelpCircle stroke={2} className="-mb-px size-4.5" />
                    Find your product key
                </TextLink>
            }
            submitLabel="Activate Stash Pro"
            submitDisabled={!key.trim()}
        >
            <SegmentedStashProductKeyField
                containerClassName="max-w-xl"
                label="Stash Pro product key"
                name="productKey"
                aria-describedby={
                    feedback?.kind === "error" ? errorId : undefined
                }
                type="password"
                required
                autoComplete="off"
                spellCheck={false}
                value={key}
                disabled={busy}
                maxLength={29}
                onValueChange={(value: string) => {
                    setKey(value);
                    setFeedback(null);
                }}
                hint={
                    <>
                        Enter the 25-character Stash Pro product key. Product
                        keys are generated when you add your instance in{" "}
                        <TextLink
                            href={KEYS_URL}
                            target="_blank"
                            rel="noopener noreferrer"
                        >
                            your Stash Pro account
                        </TextLink>
                        .
                    </>
                }
            />

            {feedback?.kind === "error" && (
                <p
                    id={errorId}
                    role="alert"
                    className="text-sm text-red-700 dark:text-red-300"
                >
                    {feedback.message}
                </p>
            )}

            {feedback?.kind === "success" && (
                <p role="status" className="text-sm">
                    {feedback.message}
                </p>
            )}

            {replacing && (
                <div className="max-w-xl space-y-3">
                    <p role="alert" className="text-sm leading-5">
                        A different activation is pending. If the service
                        already accepted it, replacing it may require revoking
                        or reissuing its product key. Your confirmed features
                        remain available until the replacement is confirmed.
                    </p>

                    <div className="flex flex-wrap gap-2">
                        <Button
                            variant="primary"
                            disabled={busy}
                            onClick={() => void submit(true)}
                        >
                            Replace pending activation
                        </Button>

                        <Button
                            disabled={busy}
                            onClick={() => setFeedback(null)}
                        >
                            Keep pending activation
                        </Button>
                    </div>
                </div>
            )}
        </EntryDialog>
    );
};
