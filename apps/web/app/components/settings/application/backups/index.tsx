"use client";

import { Button } from "@repo/design-system/components/button";
import { LayerCard } from "@repo/design-system/components/layer-card";
import { Spinner } from "@repo/design-system/components/spinner";
import { isSecureRecoveryOrigin } from "@repo/setup/recovery";
import { IconDatabaseExport, IconShieldKey } from "@tabler/icons-react";
import { useQueryClient } from "@tanstack/react-query";
import { type ReactElement, useState } from "react";
import { useCsrf } from "@/app/context/csrf-provider";
import {
    backupsQueryKey,
    serviceHeaders,
    serviceJson,
    useBackups,
    usePro,
} from "@/lib/instance-services/client";
import {
    type BackupChanges,
    type BackupSettingsView,
    type BackupsState,
    backupSettingsSchema,
} from "@/lib/instance-services/contracts";
import {
    ServiceRequestError,
    serviceError,
    serviceMessage,
} from "@/lib/instance-services/errors";
import { useRecoveryDownload } from "@/lib/instance-services/use-recovery-download";
import {
    useServiceAccess,
    useServiceTask,
} from "@/lib/instance-services/use-service-task";
import { useJobCommand, useJobs } from "@/lib/jobs/client";
import { ServiceFeedback } from "../service-feedback";
import { BackupArchives } from "./archives";
import { BackupJobControls } from "./jobs";
import { BackupPanelLayout } from "./panel";
import { BackupSettingsEditor } from "./preferences";
import { BackupRecoveryKey } from "./recovery-key";
import { BackupScheduleSummary } from "./schedule";

/** Coordinates pending settings and recovery key confirmation with the backup job controls. */
export const BackupsPanel = (): ReactElement => {
    const client = useQueryClient();
    const { csrfToken } = useCsrf();
    const task = useServiceTask();
    const download = useRecoveryDownload();
    const [blocked, setBlocked] = useState(false);
    const [dirty, setDirty] = useState(false);
    const [confirmedKeyId, setConfirmedKeyId] = useState<string | null>(null);
    const [message, setMessage] = useState("");

    const query = useBackups(!blocked);
    const pro = usePro(!blocked);
    const jobs = useJobs(null, !blocked, "backups");
    const mutation = useJobCommand();

    // Keep queries disabled for the rest of this mount once administrator access is lost
    const denied = useServiceAccess(
        [query.error, pro.error, jobs.error, mutation.error, task.error],
        task.abort,
        blocked,
    );
    if (denied && !blocked) setBlocked(true);

    const busy = task.busy || mutation.isPending;
    const remoteConfirmed =
        pro.data?.features.includes("remote_backups") ?? false;

    /**
     * Loads the current server snapshot before the editor reapplies its draft.
     *
     * @returns The current settings, including environment overrides.
     *
     * @throws A request error if the refresh fails or produces no backup data.
     */
    const reloadSettings = async (): Promise<BackupSettingsView> => {
        const result = await query.refetch();
        if (result.error) throw result.error;
        if (!result.data)
            throw new ServiceRequestError(503, "invalid_response");

        return result.data.settings;
    };

    /**
     * Saves a revision-checked patch and updates the shared backup cache.
     *
     * @param revision - The server revision on which the draft is based.
     * @param changes - The fields changed in the editor.
     *
     * @returns The saved settings with metadata from the last loaded backup view.
     *
     * @throws A request error if the patch fails or the task becomes inactive.
     */
    const saveSettings = async (
        revision: number,
        changes: BackupChanges,
    ): Promise<BackupSettingsView> => {
        setMessage("");

        // Send only the draft changes and the revision they were based on
        const saved = await task.run(async (signal: AbortSignal) =>
            serviceJson(
                await fetch("/_core/admin/backups/settings", {
                    method: "PATCH",
                    signal,
                    headers: serviceHeaders(csrfToken),
                    body: JSON.stringify({ revision, changes }),
                }),
                backupSettingsSchema,
            ),
        );

        // Cancel older reads before applying the patch so a stale response cannot overwrite it
        await client.cancelQueries({ queryKey: backupsQueryKey });
        task.ensureActive();
        client.setQueryData<BackupsState>(
            backupsQueryKey,
            (previous: BackupsState | undefined) =>
                previous && {
                    ...previous,
                    settings: { ...previous.settings, ...saved },
                },
        );

        setMessage("Backup settings saved.");
        void client.invalidateQueries({ queryKey: ["application-settings"] });

        return {
            ...saved,
            environmentKeys: query.data?.settings.environmentKeys ?? [],
            recoveryKeyId: query.data?.settings.recoveryKeyId ?? null,
            recoveryKeyUnavailable:
                query.data?.settings.recoveryKeyUnavailable ?? false,
        };
    };

    /**
     * Downloads the recovery key and retains only its ID in component state.
     * Request and download failures are reported through the service task.
     */
    const downloadRecoveryKey = async (): Promise<void> => {
        if (busy) return;

        setMessage("");

        try {
            const keyId = await task.run(async (signal: AbortSignal) => {
                // Require a secure browser origin before preparing the key exchange
                if (!isSecureRecoveryOrigin(location.origin))
                    throw new ServiceRequestError(
                        0,
                        "insecure_recovery_transport",
                    );

                // Load the transport on demand and send the server an ephemeral recipient
                const { createRecoveryKeyRecipient } = await import(
                    "@repo/shared/recovery-key-transport.ts"
                );
                const recipient = await createRecoveryKeyRecipient();
                signal.throwIfAborted();

                const response = await fetch(
                    "/_core/admin/backups/recovery-key",
                    {
                        method: "POST",
                        signal,
                        headers: serviceHeaders(csrfToken),
                        body: JSON.stringify(recipient.request),
                        cache: "no-store",
                    },
                );
                if (!response.ok) return serviceError(response);

                // Check the response envelope before parsing and opening the encrypted key
                const blob = await response.blob();
                if (
                    blob.size > 4096 ||
                    !blob.type.startsWith("application/json")
                )
                    throw new ServiceRequestError(502, "invalid_response");

                const key = await blob
                    .text()
                    .then((text: string) => {
                        const envelope: unknown = JSON.parse(text);

                        return recipient.open(envelope);
                    })
                    .catch(() => {
                        throw new ServiceRequestError(502, "invalid_response");
                    });

                // A cancelled task must not trigger a plaintext file download
                signal.throwIfAborted();
                try {
                    download(
                        new Blob([JSON.stringify(key)], {
                            type: "application/json",
                        }),
                    );
                } catch {
                    throw new ServiceRequestError(0, "download_failed");
                }

                return key.id;
            });

            // Keep only the identifier of the key successfully handed to the browser
            setConfirmedKeyId(keyId);
            setMessage(
                "Recovery key download started. Store it separately from your backups and keep it for every archive encrypted with this key.",
            );
            await query.refetch();
        } catch {
            // The task exposes a safe error message through the panel's feedback
        }
    };

    if (denied)
        return (
            <p role="alert">
                Your administrator access is no longer available. Reload the
                page to continue.
            </p>
        );

    if (query.isPending)
        return (
            <p role="status" className="flex items-center gap-2 py-6">
                <Spinner className="size-4" />
                Loading backups…
            </p>
        );

    if (!query.data)
        return (
            <div role="alert" className="space-y-3">
                <p>
                    {serviceMessage(
                        query.error,
                        "Backups could not be loaded. Try again.",
                    )}
                </p>

                <Button
                    variant="secondary"
                    disabled={query.isFetching}
                    onClick={() => {
                        void query.refetch();
                    }}
                >
                    Try again
                </Button>
            </div>
        );

    const settings = query.data.settings;
    // A replacement key requires a fresh confirmation before encrypted runs can start
    const keyConfirmed =
        !settings.recoveryKeyUnavailable &&
        confirmedKeyId !== null &&
        confirmedKeyId === settings.recoveryKeyId;

    return (
        <BackupPanelLayout
            proRefreshFailed={Boolean(pro.error)}
            className="flex flex-col gap-6 lg:flex-row lg:gap-12"
        >
            <div className="lg:w-9/12">
                <ServiceFeedback error={task.error} message={message} />

                <BackupJobControls query={jobs} busy={busy} />

                <BackupArchives records={query.data.backups} />
            </div>

            <div className="space-y-6 lg:w-3/12">
                <LayerCard>
                    <LayerCard.Secondary icon={IconDatabaseExport}>
                        Backup settings
                    </LayerCard.Secondary>

                    <LayerCard.Primary className="p-0">
                        <BackupSettingsEditor
                            settings={settings}
                            remoteConfirmed={remoteConfirmed}
                            busy={busy}
                            save={saveSettings}
                            reload={reloadSettings}
                            onDirtyChange={setDirty}
                        />
                    </LayerCard.Primary>
                </LayerCard>

                <BackupScheduleSummary
                    query={jobs}
                    keyReady={!settings.encryption || keyConfirmed}
                    dirty={dirty}
                    busy={busy}
                    command={mutation.mutateAsync}
                />

                <LayerCard>
                    <LayerCard.Secondary icon={IconShieldKey}>
                        Recovery key
                    </LayerCard.Secondary>

                    <LayerCard.Primary className="p-4">
                        <BackupRecoveryKey
                            settings={settings}
                            busy={busy}
                            download={downloadRecoveryKey}
                            confirmed={keyConfirmed}
                            onConfirm={(checked) =>
                                setConfirmedKeyId(
                                    checked ? settings.recoveryKeyId : null,
                                )
                            }
                        />

                        <Button
                            className="mt-2 w-full justify-center"
                            variant="ghost"
                            disabled={busy || query.isFetching}
                            onClick={() => void query.refetch()}
                        >
                            Refresh backups
                        </Button>
                    </LayerCard.Primary>
                </LayerCard>
            </div>
        </BackupPanelLayout>
    );
};
