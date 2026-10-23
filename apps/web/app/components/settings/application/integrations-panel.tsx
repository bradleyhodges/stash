"use client";

import type { InstanceConfigState } from "@repo/database/instance-config/resolve";
import {
    configEnvironmentName,
    type InstanceConfigPatch,
    isSecretConfigKey,
} from "@repo/database/instance-config/schema";
import {
    Dialog,
    DialogContent,
    DialogTrigger,
} from "@repo/design-system/components/dialog";
import { Button } from "@repo/design-system/components/kumo/components/button";
import { Switch } from "@repo/design-system/components/switch";
import { useRef, useState } from "react";
import { useInstanceConfigMutation } from "@/lib/instance-config/client";
import {
    SettingsRequestError,
    settingsAccessDenied,
} from "@/lib/notifications/settings-response";
import {
    type IntegrationDefinition,
    integrations,
} from "./integration-definitions";
import { IntegrationDialog } from "./integration-dialog";

export function IntegrationsPanel({
    state,
    reload,
    encryptionReady,
}: {
    state: InstanceConfigState;
    reload: () => Promise<InstanceConfigState>;
    encryptionReady: boolean;
}) {
    const [snapshot, setSnapshot] = useState(state);
    const [pending, setPending] = useState<string | null>(null);
    const [error, setError] = useState<{
        id: string;
        message: string;
        conflict: boolean;
    } | null>(null);
    const [denied, setDenied] = useState(false);
    const [message, setMessage] = useState("");
    const inFlight = useRef(false);
    const mutation = useInstanceConfigMutation();
    if (state.version > snapshot.version) setSnapshot(state);

    async function save(
        integration: IntegrationDefinition,
        input: InstanceConfigPatch,
    ) {
        if (inFlight.current)
            throw new Error(
                "Another integration is being saved. Try again when it finishes.",
            );
        inFlight.current = true;
        setPending(integration.id);
        setError(null);
        setMessage("");
        mutation.reset();
        try {
            const saved = await mutation.mutateAsync(input);
            setSnapshot(saved);
            setMessage(`${integration.name} settings saved.`);
        } catch (cause) {
            if (settingsAccessDenied(cause)) setDenied(true);
            setError({
                id: integration.id,
                message:
                    cause instanceof Error
                        ? cause.message
                        : "Integration could not be saved.",
                conflict:
                    cause instanceof SettingsRequestError &&
                    cause.status === 409,
            });
            throw cause;
        } finally {
            inFlight.current = false;
            setPending(null);
        }
    }
    async function refresh(id: string) {
        setPending(id);
        try {
            const latest = await reload();
            setSnapshot(latest);
            setError(null);
            return latest;
        } catch (cause) {
            if (settingsAccessDenied(cause)) setDenied(true);
            setError({
                id,
                message:
                    cause instanceof Error
                        ? cause.message
                        : "Settings could not be loaded.",
                conflict: true,
            });
            throw cause;
        } finally {
            setPending(null);
        }
    }
    if (denied)
        return (
            <p role="alert">
                Your administrator access is no longer available. Reload the
                page to continue.
            </p>
        );
    return (
        <div className="space-y-4">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                {integrations.map((integration) => (
                    <IntegrationCard
                        key={integration.id}
                        integration={integration}
                        state={snapshot}
                        busy={pending !== null}
                        saving={pending === integration.id}
                        encryptionReady={encryptionReady}
                        error={error?.id === integration.id ? error : null}
                        save={(input) => save(integration, input)}
                        reload={() => refresh(integration.id)}
                    />
                ))}
            </div>
            {message && (
                <p role="status" className="text-sm">
                    {message}
                </p>
            )}
        </div>
    );
}

function IntegrationCard({
    integration,
    state,
    busy,
    saving,
    encryptionReady,
    error,
    save,
    reload,
}: {
    integration: IntegrationDefinition;
    state: InstanceConfigState;
    busy: boolean;
    saving: boolean;
    encryptionReady: boolean;
    error: { message: string; conflict: boolean } | null;
    save: (input: InstanceConfigPatch) => Promise<void>;
    reload: () => Promise<InstanceConfigState>;
}) {
    const [open, setOpen] = useState(false);
    const overridden = state.overrides[integration.enabledKey];
    const configured = integration.fieldKeys.some((key) =>
        isSecretConfigKey(key)
            ? state.secrets[key].configured
            : Boolean(state.values[key]),
    );
    const environmentId = `integration-${integration.id}-environment`;
    return (
        <Dialog
            open={open}
            onOpenChange={(next, details) => {
                if (busy && !next) details.cancel();
                else setOpen(next);
            }}
        >
            <section
                aria-labelledby={`integration-${integration.id}-title`}
                className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-kumo-line bg-kumo-base"
            >
                <div className="flex-1 space-y-3 p-5">
                    <div
                        aria-hidden="true"
                        className="flex size-10 items-center justify-center rounded-lg border border-kumo-line bg-kumo-control font-semibold text-kumo-default"
                    >
                        {integration.initials}
                    </div>
                    <div className="space-y-2">
                        <h2
                            id={`integration-${integration.id}-title`}
                            className="font-semibold text-base"
                        >
                            {integration.name}
                        </h2>
                        <p className="text-kumo-subtle text-sm leading-5">
                            {integration.description}
                        </p>
                    </div>
                    {integration.fieldKeys.length > 0 && (
                        <p className="text-kumo-subtle text-xs">
                            {configured
                                ? "Credentials configured"
                                : "Credentials not configured"}
                        </p>
                    )}
                    {overridden && (
                        <p
                            id={environmentId}
                            className="break-words text-kumo-subtle text-xs [overflow-wrap:anywhere]"
                        >
                            Managed by{" "}
                            {configEnvironmentName(integration.enabledKey)} on
                            the server.
                        </p>
                    )}
                    {error && !open && (
                        <div className="space-y-2">
                            <p
                                role="alert"
                                className="text-red-700 text-sm dark:text-red-400"
                            >
                                {error.message}
                            </p>
                            {error.conflict && (
                                <Button
                                    type="button"
                                    variant="secondary"
                                    disabled={busy}
                                    onClick={() => {
                                        void reload().catch(() => undefined);
                                    }}
                                >
                                    Reload settings
                                </Button>
                            )}
                        </div>
                    )}
                </div>
                <div className="flex items-center justify-between gap-4 border-kumo-line border-t bg-kumo-tint px-5 py-3">
                    <DialogTrigger
                        render={
                            <Button
                                type="button"
                                variant="secondary"
                                disabled={busy}
                                aria-label={`Configure ${integration.name}`}
                            />
                        }
                    >
                        Configure
                    </DialogTrigger>
                    {integration.required ? (
                        <span className="font-medium text-kumo-default text-sm">
                            Required
                        </span>
                    ) : (
                        <div className="flex items-center gap-2">
                            {saving && (
                                <span
                                    role="status"
                                    className="text-kumo-subtle text-xs"
                                >
                                    Saving…
                                </span>
                            )}
                            <Switch
                                className="data-unchecked:bg-gray-500 dark:data-unchecked:bg-gray-400 dark:[&[data-unchecked]_[data-slot=switch-thumb]]:bg-gray-950"
                                aria-label={`Enable ${integration.name}`}
                                aria-describedby={
                                    overridden ? environmentId : undefined
                                }
                                checked={
                                    state.values[integration.enabledKey] ===
                                    true
                                }
                                disabled={busy || overridden || error?.conflict}
                                onCheckedChange={(checked) => {
                                    void save({
                                        version: state.version,
                                        values: {
                                            [integration.enabledKey]: checked,
                                        },
                                    }).catch(() => undefined);
                                }}
                            />
                        </div>
                    )}
                </div>
            </section>
            <DialogContent
                className="max-h-[calc(100dvh-2rem)] overflow-y-auto"
                showCloseButton={!busy}
            >
                {open && (
                    <IntegrationDialog
                        integration={integration}
                        state={state}
                        busy={busy}
                        encryptionReady={encryptionReady}
                        save={save}
                        reload={reload}
                        close={() => setOpen(false)}
                    />
                )}
            </DialogContent>
        </Dialog>
    );
}
