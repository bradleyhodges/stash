"use client";

import { Checkbox } from "@repo/design-system/components/checkbox";
import { Button } from "@repo/design-system/components/kumo/components/button";
import { Spinner } from "@repo/design-system/components/spinner";
import { cn } from "@repo/design-system/lib/utils";
import { isSecureRecoveryOrigin } from "@repo/setup/recovery";
import { useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";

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

import styles from "../../../wealth/shared/workspace-motion.module.css";
import {
    ConfigSectionContent,
    ConfigSectionHeader,
    ConfigSubsectionHeader,
} from "../config-section";
import { ServiceFeedback } from "../service-feedback";
import { BackupArchives } from "./backup-archives";
import { BackupJobControls } from "./backup-jobs";
import { BackupSettingsEditor } from "./backup-settings";

export function BackupsPanel() {
    const client = useQueryClient();
    const { csrfToken } = useCsrf();
    const task = useServiceTask();
    const download = useRecoveryDownload();
    const [blocked, setBlocked] = useState(false);
    const query = useBackups(!blocked);
    const pro = usePro(!blocked);
    const jobs = useJobs(null, !blocked, "backups");
    const mutation = useJobCommand();
    const denied = useServiceAccess(
        [query.error, pro.error, jobs.error, mutation.error, task.error],
        task.abort,
        blocked,
    );
    if (denied && !blocked) setBlocked(true);
    const [dirty, setDirty] = useState(false);
    const [confirmedKeyId, setConfirmedKeyId] = useState<string | null>(null);
    const [message, setMessage] = useState("");
    const busy = task.busy || mutation.isPending;
    const remoteConfirmed =
        pro.data?.features.some((feature) => feature === "remote_backups") ??
        false;

    async function reload() {
        const result = await query.refetch();
        if (result.error) throw result.error;
        if (!result.data)
            throw new ServiceRequestError(503, "invalid_response");

        return result.data.settings;
    }
    async function save(revision: number, changes: BackupChanges) {
        setMessage("");
        const saved = await task.run(async (signal) =>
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
        await client.cancelQueries({ queryKey: backupsQueryKey });
        task.ensureActive();
        client.setQueryData<BackupsState>(backupsQueryKey, (previous) =>
            previous
                ? { ...previous, settings: { ...previous.settings, ...saved } }
                : previous,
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
    }
    async function recoveryKey() {
        if (busy) return;
        setMessage("");
        try {
            const keyId = await task.run(async (signal) => {
                if (!isSecureRecoveryOrigin(location.origin))
                    throw new ServiceRequestError(
                        0,
                        "insecure_recovery_transport",
                    );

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
                const blob = await response.blob();
                if (
                    blob.size > 4096 ||
                    !blob.type.startsWith("application/json")
                )
                    throw new ServiceRequestError(502, "invalid_response");
                const key = await blob
                    .text()
                    .then((text) => recipient.open(JSON.parse(text)))
                    .catch(() => {
                        throw new ServiceRequestError(502, "invalid_response");
                    });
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
            setConfirmedKeyId(keyId);
            setMessage(
                "Recovery key download started. Store it separately from your backups and keep it for every archive encrypted with this key.",
            );
            await query.refetch();
        } catch {
            // The task reports the failure without exposing the recovery key.
        }
    }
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
    const keyConfirmed =
        !settings.recoveryKeyUnavailable &&
        confirmedKeyId !== null &&
        settings.recoveryKeyId === confirmedKeyId;

    return (
        <div
            className={cn("mt-0! space-y-4 p-0!", styles.section)}
            data-slot="panel"
        >
            <ConfigSectionHeader
                title="Backups"
                description="Keep recoverable copies of this instance and choose when they are created."
            />
            <ConfigSectionContent>
                <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
                    <p className="max-w-3xl text-sm text-kumo-subtle">
                        Each archive includes the database, files, application
                        credentials and original application encryption key. New
                        encrypted backups use post-quantum protection. Existing
                        recovery keys work with the new format.
                    </p>
                    <Button
                        variant="secondary"
                        disabled={query.isFetching || busy}
                        onClick={() => {
                            void query.refetch();
                            void pro.refetch();
                            void jobs.refetch();
                        }}
                    >
                        Refresh backups
                    </Button>
                </div>
                {query.error && (
                    <p role="alert" className="mb-4 text-sm">
                        {serviceMessage(
                            query.error,
                            "The latest backup information could not be loaded. Showing the last loaded information.",
                        )}
                    </p>
                )}
                {pro.error && (
                    <p role="status" className="mb-4 text-sm text-kumo-subtle">
                        Pro status could not be refreshed. Any previously
                        confirmed remote-backup feature is retained.
                    </p>
                )}
                <BackupSettingsEditor
                    settings={settings}
                    remoteConfirmed={remoteConfirmed}
                    busy={busy}
                    save={save}
                    reload={reload}
                    onDirtyChange={setDirty}
                />
                <BackupRecoveryKey
                    settings={settings}
                    busy={busy}
                    download={recoveryKey}
                    confirmed={keyConfirmed}
                    onConfirm={(checked) =>
                        setConfirmedKeyId(
                            checked ? settings.recoveryKeyId : null,
                        )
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
            </ConfigSectionContent>
        </div>
    );
}

/** Offer download and confirmation for the current key without blocking archive access during repair. */
const BackupRecoveryKey = ({
    settings,
    busy,
    download,
    confirmed,
    onConfirm,
}: {
    settings: BackupsState["settings"];
    busy: boolean;
    download: () => void;
    confirmed: boolean;
    onConfirm: (checked: boolean) => void;
}) => {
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
