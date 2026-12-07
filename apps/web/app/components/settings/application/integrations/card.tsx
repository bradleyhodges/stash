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
import { Button } from "@repo/design-system/components/button";
import {
    Dialog,
    DialogContent,
    DialogTrigger,
} from "@repo/design-system/components/dialog";
import { Spinner } from "@repo/design-system/components/spinner";
import { Switch } from "@repo/design-system/components/switch";
import { font } from "@repo/design-system/fonts";
import { cn } from "@repo/design-system/lib/utils";
import { IconAlertTriangle, IconSettings } from "@tabler/icons-react";
import { type ReactElement, useState } from "react";
import type { IntegrationDefinition } from "./definitions";
import { IntegrationDialog } from "./dialog";

/**
 * Shows integration readiness and exposes configuration with environment-managed values
 * identified.
 *
 * @param props - The integration definition, current configuration and save actions.
 */
export const IntegrationCard = ({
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
}): ReactElement => {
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
};
