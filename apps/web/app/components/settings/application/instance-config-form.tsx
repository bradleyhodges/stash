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
import { useState } from "react";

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
import { configDraftForSubmission } from "./config-field-state";
import { ConfigSection } from "./config-section";
import { configSections, configTabs } from "./config-sections";

const fields = configTabs
    .filter(({ value }) => value !== "integrations")
    .flatMap(({ value }) =>
        configSections[value].flatMap((section) => section.fields),
    );

export function InstanceConfigForm({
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
}) {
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
    if (!dirty && state.version > snapshot.version) setSnapshot(state);
    const submissionDraft = configDraftForSubmission(fields, snapshot, draft);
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
    function change(
        key: InstanceConfigKey,
        value: string | number | boolean | undefined,
    ) {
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
    }
    function failure(cause: unknown) {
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
    }
    async function save() {
        if (!dirty) return;
        mutation.reset();
        setError("");
        setMessage("");
        try {
            const saved = await mutation.mutateAsync(
                instanceConfigPatchSchema.parse({
                    version: snapshot.version,
                    values: submissionDraft,
                }),
            );
            setSnapshot(saved);
            setDraft({});
            setConflict(false);
            setMessage("Application settings saved.");
            form.methods.reset(form.methods.getValues());
        } catch (cause) {
            failure(cause);
        }
    }
    async function refresh(keepDraft: boolean) {
        setReloading(true);
        setError("");
        mutation.reset();
        try {
            const latest = await reload();
            setSnapshot(latest);
            setDraft((previous) =>
                keepDraft
                    ? Object.fromEntries(
                          Object.entries(previous).filter(
                              ([key]) =>
                                  !latest.overrides[key as InstanceConfigKey],
                          ),
                      )
                    : {},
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
    }
    async function generateKeys() {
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
    }
    if (denied)
        return (
            <p role="alert">
                Your administrator access is no longer available. Reload the
                page to continue.
            </p>
        );
    const formTabs = configTabs.filter((item) => item.value !== "integrations");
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
                        {configSections[value].map((section) => (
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
}
