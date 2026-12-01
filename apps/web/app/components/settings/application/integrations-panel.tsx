"use client";

import type { InstanceConfigState } from "@repo/database/instance-config/resolve";
import {
    configEnvironmentName,
    type InstanceConfigPatch,
    isSecretConfigKey,
} from "@repo/database/instance-config/schema";
import {
    Avatar,
    AvatarFallback,
    AvatarImage,
} from "@repo/design-system/components/avatar";
import {
    Dialog,
    DialogContent,
    DialogTrigger,
} from "@repo/design-system/components/dialog";
import { Button } from "@repo/design-system/components/kumo/components/button";
import { Spinner } from "@repo/design-system/components/spinner";
import { Switch } from "@repo/design-system/components/switch";
import { font } from "@repo/design-system/fonts";
import { cn } from "@repo/design-system/lib/utils";
import { IconAlertTriangle, IconSettings } from "@tabler/icons-react";
import { useRef, useState } from "react";

import { useInstanceConfigMutation } from "@/lib/instance-config/client";
import {
    SettingsRequestError,
    settingsAccessDenied,
} from "@/lib/notifications/settings-response";

import styles from "../../wealth/shared/workspace-motion.module.css";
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
        <div
            className={cn("mt-0! space-y-4 p-0!", styles.section)}
            data-slot="panel"
        >
            <div className="flex min-w-0 flex-col gap-1 rounded-2xl bg-accent p-10 lg:mb-8 xl:-mx-10">
                <h1 className="flex items-center gap-2.5 text-xl! leading-tight font-bold tracking-tight sm:text-[1.3rem]!">
                    Integrations
                </h1>

                <p className="max-w-3xl text-base leading-5 text-kumo-subtle dark:text-kumo-subtle">
                    Configure the external services that Stash uses to enrich
                    your wealth data and show you relevant insights.
                </p>
            </div>

            <section data-slot="frame-panel">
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
            </section>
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
    const configuredFields = integration.fieldKeys.filter((key) =>
        isSecretConfigKey(key)
            ? state.secrets[key].configured
            : Boolean(state.values[key]),
    ).length;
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
                <div className="flex-1 space-y-3 p-7 pb-9">
                    <Avatar
                        aria-hidden="true"
                        className="mb-5 flex size-8 items-center justify-center font-semibold text-kumo-default shadow-none after:hidden!"
                    >
                        <AvatarImage
                            src={integration.icon.light}
                            alt={integration.name}
                            className="rounded-none! object-contain dark:hidden"
                        />
                        <AvatarImage
                            src={integration.icon.dark}
                            alt={integration.name}
                            className="hidden rounded-none! object-contain dark:block"
                        />
                        <AvatarFallback>{integration.initials}</AvatarFallback>
                    </Avatar>

                    <div className="space-y-2">
                        <h2
                            id={`integration-${integration.id}-title`}
                            className={cn(
                                "text-xl! font-bold text-gray-800 dark:text-white/90",
                                font.figtree.className,
                            )}
                        >
                            {integration.name}
                        </h2>

                        <p className="max-w-xs text-sm leading-5 text-gray-500 dark:text-gray-400">
                            {integration.description}
                        </p>
                    </div>

                    {overridden && (
                        <p
                            id={environmentId}
                            className="text-xs wrap-anywhere text-kumo-subtle"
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
                                className="text-sm text-red-700 dark:text-red-400"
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

                <div className="flex items-center justify-between gap-4 border-t border-kumo-line bg-kumo-tint px-5 py-3">
                    <div className="flex flex-row items-center gap-4">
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
                            <IconSettings stroke={2} className="size-4" />
                        </DialogTrigger>

                        {integration.fieldKeys.length > 0 &&
                            state.values[integration.enabledKey] === true &&
                            configuredFields < integration.fieldKeys.length && (
                                <p className="flex flex-row items-center gap-1 text-xs font-medium text-red-700">
                                    <IconAlertTriangle
                                        stroke={2}
                                        className="size-3.5"
                                    />
                                    <span>
                                        {configuredFields
                                            ? "Partially configured"
                                            : "Not configured"}
                                    </span>
                                </p>
                            )}
                    </div>

                    {integration.required ? (
                        <div className="flex items-center gap-2">
                            <span className="text-xs text-kumo-subtle">
                                Required
                            </span>
                            <Switch
                                aria-hidden
                                checked={true}
                                disabled={true}
                            />
                        </div>
                    ) : (
                        <div className="flex items-center gap-2">
                            {saving && (
                                <span
                                    role="status"
                                    className="flex flex-row items-center gap-1 text-xs text-kumo-subtle"
                                >
                                    <Spinner className="size-3 text-kumo-subtle" />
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
