import type { InstanceConfigState } from "@repo/database/instance-config/resolve";
import {
    type InstanceConfig,
    type InstanceConfigKey,
    type InstanceConfigPatch,
    instanceConfigPatchSchema,
    isSecretConfigKey,
} from "@repo/database/instance-config/schema";
import {
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@repo/design-system/components/dialog";
import { Button } from "@repo/design-system/components/kumo/components/button";
import Image from "next/image";
import Link from "next/link";
import { type ReactElement, useMemo, useState } from "react";
import {
    SettingsRequestError,
    settingsAccessDenied,
} from "@/lib/notifications/settings-response";
import {
    AppFormProvider,
    focusFormError,
    useAppForm,
} from "../../../wealth/forms/form-state";
import { ConfigField } from "../config-field";
import {
    configDraftForSubmission,
    configDraftWithoutOverrides,
} from "../config-field/state";
import { type IntegrationDefinition, integrationFields } from "./definitions";

/** Keeps credential edits with the version opened by the administrator until saving or reloading. */
export const IntegrationDialog = ({
    integration,
    state,
    busy,
    encryptionReady,
    save,
    reload,
    close,
}: {
    integration: IntegrationDefinition;
    state: InstanceConfigState;
    busy: boolean;
    encryptionReady: boolean;
    save: (input: InstanceConfigPatch) => Promise<void>;
    reload: () => Promise<InstanceConfigState>;
    close: () => void;
}): ReactElement => {
    const [snapshot, setSnapshot] = useState(state);
    const [draft, setDraft] = useState<Partial<InstanceConfig>>({});
    const [error, setError] = useState("");
    const [conflict, setConflict] = useState(false);
    const [reloading, setReloading] = useState(false);
    // The catalogue stays fixed while the user edits credentials or reloads their saved values
    const fields = useMemo(() => integrationFields(integration), [integration]);
    const submissionDraft = configDraftForSubmission(fields, snapshot, draft);
    const stale = conflict || snapshot.version !== state.version;
    const disabled = busy || reloading;
    const form = useAppForm(() => {
        const parsed = instanceConfigPatchSchema.safeParse({
            version: snapshot.version,
            values: submissionDraft,
        });

        return parsed.success
            ? {}
            : Object.fromEntries(
                  parsed.error.issues.map((issue) => [
                      issue.path.slice(1).join("."),
                      issue.message,
                  ]),
              );
    });

    /**
     * Tracks changed values while keeping an untouched credential out of the draft.
     *
     * @param key - The setting being edited.
     * @param value - The draft value, or undefined to discard the edit.
     */
    const change = (
        key: InstanceConfigKey,
        value: string | number | boolean | undefined,
    ): void => {
        setDraft((previous) => {
            const next = { ...previous };
            if (
                value === undefined ||
                (!isSecretConfigKey(key) && value === snapshot.values[key])
            )
                delete next[key];
            else Object.assign(next, { [key]: value });

            return next;
        });
    };

    /** Saves the validated draft and closes the dialog after the server confirms the update. */
    const submit = async (): Promise<void> => {
        if (disabled || stale || !Object.keys(draft).length) return;

        setError("");

        try {
            // Send only eligible fields against the revision on which the dialog was opened
            await save(
                instanceConfigPatchSchema.parse({
                    version: snapshot.version,
                    values: submissionDraft,
                }),
            );

            setDraft({});
            close();
        } catch (cause) {
            if (settingsAccessDenied(cause)) {
                setDraft({});
                close();

                return;
            }
            setConflict(
                cause instanceof SettingsRequestError && cause.status === 409,
            );
            setError(
                cause instanceof Error
                    ? cause.message
                    : "Credentials could not be saved.",
            );
        }
    };

    /** Reloads the configuration and retains edits that the server still lets the user change. */
    const refresh = async (): Promise<void> => {
        setReloading(true);
        setError("");

        try {
            const latest = await reload();

            // Some fields may have become environment-managed while the dialog was open
            setSnapshot(latest);
            setDraft((previous) =>
                configDraftWithoutOverrides(latest, previous),
            );
            setConflict(false);
            form.methods.reset();
        } catch (cause) {
            if (settingsAccessDenied(cause)) {
                setDraft({});
                close();

                return;
            }
            setError(
                cause instanceof Error
                    ? cause.message
                    : "Settings could not be loaded.",
            );
        } finally {
            setReloading(false);
        }
    };

    return (
        <AppFormProvider form={form}>
            <form
                noValidate
                className="space-y-5 [&_label_[data-slot=badge]]:text-gray-600 [&+[data-slot='dialog-close']]:text-white! [&+[data-slot='dialog-close']]:hover:bg-gray-800/80!"
                onSubmit={form.methods.handleSubmit(submit, () =>
                    focusFormError(form),
                )}
            >
                <DialogHeader className="mb-6">
                    <div
                        className="-m-6 mb-3 flex min-h-32 w-[calc(100%+48px)] flex-row items-center justify-center gap-4 md:min-h-40 lg:pt-2"
                        style={{ backgroundColor: integration.brandColour }}
                    >
                        <Image
                            src={integration.logo}
                            alt={integration.name}
                            height={60}
                            width={100}
                            className="h-10 w-auto!"
                        />
                    </div>

                    <DialogTitle className="text-lg font-bold">
                        Configure {integration.name} integration
                    </DialogTitle>

                    {integration.help && (
                        <DialogDescription className="leading-4.5">
                            {integration.help}
                        </DialogDescription>
                    )}
                </DialogHeader>

                <div className="-mx-5 space-y-4 border-y border-kumo-line bg-kumo-tint/10 px-6 pt-6 pb-8">
                    {fields.map((definition) => (
                        <ConfigField
                            key={definition.key}
                            definition={definition}
                            state={snapshot}
                            draft={draft}
                            busy={disabled}
                            encryptionReady={encryptionReady}
                            onChange={change}
                        />
                    ))}

                    {integration.id === "stripe" && (
                        <Link
                            href="/income"
                            className="font-medium text-primary underline underline-offset-4"
                        >
                            Manage Stripe accounts in Income
                        </Link>
                    )}
                </div>

                {stale && (
                    <div className="space-y-2 rounded-lg border border-kumo-line p-3">
                        <p className="text-sm">
                            Settings have changed. Load the latest version and
                            review your draft before saving.
                        </p>

                        <Button
                            type="button"
                            variant="secondary"
                            disabled={disabled}
                            onClick={refresh}
                        >
                            Reload and keep draft
                        </Button>
                    </div>
                )}

                {error && (
                    <p
                        role="alert"
                        className="text-sm text-red-700 dark:text-red-400"
                    >
                        {error}
                    </p>
                )}

                <DialogFooter>
                    <Button
                        type="button"
                        variant="ghost"
                        disabled={disabled}
                        onClick={close}
                    >
                        {fields.length ? "Cancel" : "Close"}
                    </Button>

                    {fields.length > 0 && (
                        <Button
                            type="submit"
                            variant="primary"
                            loading={busy}
                            disabled={
                                disabled || stale || !Object.keys(draft).length
                            }
                        >
                            Save credentials
                        </Button>
                    )}
                </DialogFooter>
            </form>
        </AppFormProvider>
    );
};
