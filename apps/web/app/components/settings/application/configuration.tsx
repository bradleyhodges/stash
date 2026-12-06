"use client";

import type { InstanceConfigState } from "@repo/database/instance-config/resolve";
import {
    type InstanceConfig,
    type InstanceConfigKey,
    instanceConfigPatchSchema,
    isSecretConfigKey,
} from "@repo/database/instance-config/schema";
import { Button } from "@repo/design-system/components/kumo/components/button";
import { cn } from "@repo/design-system/components/kumo/utils/cn";
import { TabsContent } from "@repo/design-system/components/tabs";
import { type ReactElement, useState } from "react";
import { useInstanceConfigMutation } from "@/lib/instance-config/client";
import {
    SettingsRequestError,
    settingsAccessDenied,
} from "@/lib/notifications/settings-response";
import {
    AppFormProvider,
    focusFormError,
    useAppForm,
} from "../../wealth/forms/form-state";
import styles from "../../wealth/shared/workspace-motion.module.css";
import {
    configDraftForSubmission,
    configDraftWithoutOverrides,
} from "./config-field/state";
import { ConfigSection } from "./config-section";
import { CONFIG_SECTIONS, CONFIG_TABS } from "./config-sections";

const CONFIGURATION_FIELDS = CONFIG_TABS.filter(
    ({ value }) => value !== "integrations",
).flatMap(({ value }) =>
    CONFIG_SECTIONS[value].flatMap((section) => section.fields),
);

/** Edits a revisioned instance configuration and keeps a draft available across conflicts. */
export const InstanceConfigForm = ({
    state,
    tab,
    setTab,
    reload,
    generatePushKeys,
    encryptionReady,
}: {
    state: InstanceConfigState;
    tab: string;
    setTab: (tab: string) => void;
    reload: () => Promise<InstanceConfigState>;
    generatePushKeys: () => Promise<InstanceConfigState | null>;
    encryptionReady: boolean;
}): ReactElement => {
    const [snapshot, setSnapshot] = useState(state);
    const [draft, setDraft] = useState<Partial<InstanceConfig>>({});
    const [error, setError] = useState("");
    const [message, setMessage] = useState("");
    const [conflict, setConflict] = useState(false);
    const [denied, setDenied] = useState(false);
    const [reloading, setReloading] = useState(false);
    const mutation = useInstanceConfigMutation();
    const busy = mutation.isPending || reloading;
    const dirty = Object.keys(draft).length > 0;

    // Adopt refetched settings only when they cannot invalidate the draft
    if (!dirty && state.version > snapshot.version) setSnapshot(state);

    const submissionDraft = configDraftForSubmission(
        CONFIGURATION_FIELDS,
        snapshot,
        draft,
    );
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
     * Records a field edit and resets its region when the draft country changes.
     *
     * @param key - The instance setting being edited.
     * @param value - The draft value, or undefined to restore the saved value.
     */
    const change = (
        key: InstanceConfigKey,
        value: string | number | boolean | undefined,
    ): void => {
        setMessage("");
        setDraft((previous) => {
            const next = { ...previous };
            if (key === "country" && !snapshot.overrides.region)
                next.region = "";
            if (
                value === undefined ||
                (!isSecretConfigKey(key) && value === snapshot.values[key])
            )
                delete next[key];
            else Object.assign(next, { [key]: value });

            return next;
        });
    };

    /**
     * Reports the request failure and drops the draft if administrator access was revoked.
     *
     * @param cause - The error from the save, reload, or key-generation request.
     */
    const failure = (cause: unknown): void => {
        if (settingsAccessDenied(cause)) {
            setDraft({});
            setDenied(true);
        }
        setConflict(
            cause instanceof SettingsRequestError && cause.status === 409,
        );
        setError(
            cause instanceof Error
                ? cause.message
                : "Settings could not be saved",
        );
    };

    /** Submits the effective draft against its saved revision. */
    const save = async (): Promise<void> => {
        if (!dirty) return;

        mutation.reset();
        setError("");
        setMessage("");

        try {
            // Submit the same filtered fields that were used for form validation
            const saved = await mutation.mutateAsync(
                instanceConfigPatchSchema.parse({
                    version: snapshot.version,
                    values: submissionDraft,
                }),
            );

            // Clear the draft after the server returns its new revision
            setSnapshot(saved);
            setDraft({});
            setConflict(false);
            setMessage("Application settings saved.");
            form.methods.reset(form.methods.getValues());
        } catch (cause) {
            failure(cause);
        }
    };

    /**
     * Reloads the current configuration after a conflict while optionally keeping editable draft fields.
     *
     * @param keepDraft - Whether to retain user edits for fields still managed locally.
     */
    const refresh = async (keepDraft: boolean): Promise<void> => {
        setReloading(true);
        setError("");
        mutation.reset();

        try {
            const latest = await reload();

            // Rebase retained edits on the latest state without keeping environment overrides
            setSnapshot(latest);
            setDraft((previous) =>
                keepDraft ? configDraftWithoutOverrides(latest, previous) : {},
            );
            setConflict(false);
            setMessage(
                keepDraft
                    ? "Latest settings loaded. Review your changes before saving."
                    : "Latest settings loaded.",
            );
            form.methods.reset();
        } catch (cause) {
            failure(cause);
        } finally {
            setReloading(false);
        }
    };

    /** Refreshes the form snapshot if the server generates new push signing keys. */
    const generateKeys = async (): Promise<void> => {
        setReloading(true);
        setError("");
        try {
            const latest = await generatePushKeys();
            if (latest) {
                setSnapshot(latest);
                setMessage("Push signing keys generated.");
            }
        } catch (cause) {
            failure(cause);
        } finally {
            setReloading(false);
        }
    };
    if (denied)
        return (
            <p role="alert">
                Your administrator access is no longer available. Reload the
                page to continue.
            </p>
        );
    const formTabs = CONFIG_TABS.filter(
        (item) => item.value !== "integrations",
    );
    const visible = formTabs.some((item) => item.value === tab);

    return (
        <AppFormProvider form={form}>
            <form
                noValidate
                className={cn(
                    visible ? "space-y-5" : "m-0!",
                    "[&_label_[data-slot=badge]]:text-gray-600",
                )}
                onSubmit={form.methods.handleSubmit(save, () =>
                    focusFormError(form),
                )}
            >
                {formTabs.map(({ value }) => (
                    <TabsContent
                        key={value}
                        value={value}
                        data-form-tab={value}
                        keepMounted
                        className={cn("space-y-5", styles.section, "space-y-5")}
                        data-slot="panel"
                        onInvalidCapture={() => setTab(value)}
                    >
                        {CONFIG_SECTIONS[value].map((section) => (
                            <ConfigSection
                                key={section.title}
                                section={section}
                                state={snapshot}
                                draft={draft}
                                busy={busy}
                                encryptionReady={encryptionReady}
                                onChange={change}
                                dirty={dirty}
                                generateKeys={generateKeys}
                            />
                        ))}
                    </TabsContent>
                ))}

                {visible && (
                    <>
                        {(conflict || state.version !== snapshot.version) && (
                            <div className="space-y-3 rounded-lg border border-kumo-line p-4">
                                <p className="text-sm">
                                    Settings have changed since this form was
                                    opened. Load the latest version before
                                    saving.
                                </p>

                                <div className="flex flex-wrap gap-2">
                                    <Button
                                        type="button"
                                        variant="secondary"
                                        disabled={busy}
                                        onClick={() => refresh(true)}
                                    >
                                        Reload and keep draft
                                    </Button>

                                    <Button
                                        type="button"
                                        variant="ghost"
                                        disabled={busy}
                                        onClick={() => refresh(false)}
                                    >
                                        Discard draft and reload
                                    </Button>
                                </div>
                            </div>
                        )}

                        {error && (
                            <p role="alert" className="text-sm text-red-600">
                                {error}
                            </p>
                        )}

                        {message && (
                            <p role="status" className="text-sm text-primary">
                                {message}
                            </p>
                        )}

                        <div className="flex flex-wrap items-center justify-end gap-3">
                            {dirty && (
                                <Button
                                    type="button"
                                    variant="ghost"
                                    disabled={busy}
                                    onClick={() => {
                                        setDraft({});
                                        setError("");
                                        setMessage("");
                                        form.methods.reset();
                                    }}
                                >
                                    Discard changes
                                </Button>
                            )}

                            <Button
                                type="submit"
                                variant="primary"
                                loading={mutation.isPending}
                                disabled={
                                    busy ||
                                    !dirty ||
                                    conflict ||
                                    state.version !== snapshot.version
                                }
                            >
                                Save changes
                            </Button>
                        </div>
                    </>
                )}
            </form>
        </AppFormProvider>
    );
};
