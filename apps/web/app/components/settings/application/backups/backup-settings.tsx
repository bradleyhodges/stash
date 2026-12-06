import { Button } from "@repo/design-system/components/kumo/components/button";
import { useRef, useState } from "react";

import type {
    BackupChanges,
    BackupSettingsView,
} from "@/lib/instance-services/contracts";
import {
    ServiceRequestError,
    serviceMessage,
} from "@/lib/instance-services/errors";

import { BackupSettingsFields } from "./backup-settings-fields";

/** Keep edits available across revisions and submit only compatible backup settings. */
export const BackupSettingsEditor = ({
    settings,
    remoteConfirmed,
    busy,
    save,
    reload,
    onDirtyChange,
}: {
    settings: BackupSettingsView;
    remoteConfirmed: boolean;
    busy: boolean;
    save: (
        revision: number,
        changes: BackupChanges,
    ) => Promise<BackupSettingsView>;
    reload: () => Promise<BackupSettingsView>;
    onDirtyChange: (dirty: boolean) => void;
}) => {
    const [snapshot, setSnapshot] = useState(settings);
    const [draft, setDraft] = useState<BackupChanges>({});
    const [conflict, setConflict] = useState(false);
    const [error, setError] = useState("");
    const [reloading, setReloading] = useState(false);
    const inFlight = useRef(false);
    const values = { ...snapshot, ...draft };
    const stale = conflict || snapshot.revision !== settings.revision;
    const disabled = busy || reloading;
    const canSave =
        !disabled &&
        !stale &&
        Object.keys(draft).length > 0 &&
        (!values.remote || values.encryption) &&
        (draft.remote !== true || remoteConfirmed);
    function update(next: BackupChanges) {
        setDraft(next);
        onDirtyChange(Object.keys(next).length > 0);
    }
    function change(key: "encryption" | "remote", value: boolean) {
        const next = { ...draft, [key]: value };
        if (value === snapshot[key]) delete next[key];
        update(next);
    }
    async function submit() {
        if (inFlight.current || !canSave) return;
        inFlight.current = true;
        setError("");
        try {
            setSnapshot(await save(snapshot.revision, draft));
            update({});
        } catch (cause) {
            setConflict(
                !(cause instanceof ServiceRequestError) ||
                    cause.status === 0 ||
                    cause.status === 409 ||
                    cause.status >= 500,
            );
            setError(
                serviceMessage(
                    cause,
                    "Backup settings could not be confirmed. Reload before trying again.",
                ),
            );
        } finally {
            inFlight.current = false;
        }
    }
    async function refresh() {
        if (inFlight.current) return;
        inFlight.current = true;
        setReloading(true);
        setError("");
        try {
            const latest = await reload();
            setSnapshot(latest);
            const managedKeys = new Set(latest.environmentKeys);
            update(
                Object.fromEntries(
                    Object.entries(draft).filter(
                        ([key]) =>
                            !managedKeys.has(key as "encryption" | "remote"),
                    ),
                ),
            );
            setConflict(false);
        } catch (cause) {
            setError(
                serviceMessage(
                    cause,
                    "The latest backup settings could not be loaded.",
                ),
            );
        } finally {
            inFlight.current = false;
            setReloading(false);
        }
    }

    return (
        <div className="space-y-4">
            <BackupSettingsFields
                settings={snapshot}
                values={values}
                remoteConfirmed={remoteConfirmed}
                disabled={disabled}
                onChange={change}
            />
            {stale && (
                <div className="space-y-2 rounded-lg border border-kumo-line p-3">
                    <p className="text-sm">
                        Backup settings have changed. Load the latest version
                        and review your draft before saving.
                    </p>
                    <Button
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
            <Button
                variant="primary"
                disabled={!canSave}
                loading={busy}
                onClick={submit}
            >
                Save backup settings
            </Button>
        </div>
    );
};
