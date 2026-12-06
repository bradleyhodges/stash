"use client";

import { Checkbox } from "@repo/design-system/components/checkbox";
import { Button } from "@repo/design-system/components/kumo/components/button";
import { Spinner } from "@repo/design-system/components/spinner";
import { isSecureRecoveryOrigin } from "@repo/setup/recovery";
import { useQueryClient } from "@tanstack/react-query";
import { type ReactElement, useId, useState } from "react";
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
import { ConfigSubsectionHeader } from "../config-section";
import { ServiceFeedback } from "../service-feedback";
import { BackupArchives } from "./archives";
import { BackupJobControls } from "./jobs";
import { BackupPanelLayout } from "./panel";
import { BackupSettingsEditor } from "./preferences";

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

            // Refresh the server's key ID so confirmation can be tied to the current key
            setConfirmedKeyId(keyId);
            setMessage(
                "Recovery key download started. Store it separately from your backups and keep it for every archive encrypted with this key.",
            );
            await query.refetch();
        } catch {
            // The task exposes a safe error message through the panel's feedback
        }
    };

    /** Refreshes backup data, the remote entitlement, and job activity together. */
    const refreshPanel = (): void => {
        void query.refetch();
        void pro.refetch();
        void jobs.refetch();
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

    // Tie confirmation to the current key before enabling manual runs or schedule activation
    const keyConfirmed =
        !settings.recoveryKeyUnavailable &&
        confirmedKeyId !== null &&
        settings.recoveryKeyId === confirmedKeyId;

    return (
        <BackupPanelLayout
            refreshDisabled={query.isFetching || busy}
            backupRefreshError={
                query.error &&
                serviceMessage(
                    query.error,
                    "The latest backup information could not be loaded. Showing the last loaded information.",
                )
            }
            proRefreshFailed={Boolean(pro.error)}
            onRefresh={refreshPanel}
        >
            <BackupSettingsEditor
                settings={settings}
                remoteConfirmed={remoteConfirmed}
                busy={busy}
                save={saveSettings}
                reload={reloadSettings}
                onDirtyChange={setDirty}
            />

            <BackupRecoveryKey
                settings={settings}
                busy={busy}
                download={downloadRecoveryKey}
                confirmed={keyConfirmed}
                onConfirm={(checked: boolean) =>
                    setConfirmedKeyId(checked ? settings.recoveryKeyId : null)
                }
            />

            <ServiceFeedback error={task.error} message={message} />

            <BackupJobControls
                query={jobs}
                keyReady={!settings.encryption || keyConfirmed}
                keyUnavailable={settings.recoveryKeyUnavailable}
                dirty={dirty}
                busy={busy}
                command={mutation.mutateAsync}
            />

            <BackupArchives records={query.data.backups} />
        </BackupPanelLayout>
    );
};

type BackupRecoveryKeyProps = {
    settings: BackupSettingsView;
    busy: boolean;
    download: () => Promise<void>;
    confirmed: boolean;
    onConfirm: (checked: boolean) => void;
};

/** A key read failure leaves archive downloads available elsewhere in the panel. */
const BackupRecoveryKey = ({
    settings,
    busy,
    download,
    confirmed,
    onConfirm,
}: BackupRecoveryKeyProps): ReactElement => {
    const labelId = useId();

    return (
        <>
            <ConfigSubsectionHeader title="Recovery key" />

            {settings.recoveryKeyUnavailable ? (
                <p role="alert" className="mb-3 max-w-3xl text-sm">
                    The saved recovery key could not be read. You can still
                    download existing backups and restore them with the matching
                    recovery key. Check the instance encryption key and saved
                    recovery key file, then refresh backups.
                </p>
            ) : (
                <>
                    <p className="mb-3 max-w-3xl text-sm text-kumo-subtle">
                        Keep the recovery key separate from your backups. You
                        need the matching key to restore an encrypted archive.
                        Downloading again returns the same key.
                    </p>

                    <Button
                        variant="secondary"
                        disabled={busy}
                        onClick={download}
                    >
                        {settings.recoveryKeyId
                            ? "Download recovery key"
                            : "Generate and download recovery key"}
                    </Button>

                    {settings.encryption && settings.recoveryKeyId && (
                        <label
                            htmlFor={labelId}
                            className="mt-3 flex w-fit cursor-pointer items-start gap-2 text-sm"
                        >
                            <Checkbox
                                className="mt-0.5"
                                id={labelId}
                                checked={confirmed}
                                disabled={busy}
                                onCheckedChange={onConfirm}
                            />

                            <span>
                                I have safely stored the current recovery key
                            </span>
                        </label>
                    )}
                </>
            )}
        </>
    );
};
