import { Button } from "@repo/design-system/components/kumo/components/button";
import { type ReactElement, useRef, useState } from "react";
import type {
    BackupChanges,
    BackupSettingsView,
} from "@/lib/instance-services/contracts";
import {
    ServiceRequestError,
    serviceMessage,
} from "@/lib/instance-services/errors";
import { BackupSettingsFields } from "./fields";

type BackupSettingsEditorProps = {
    settings: BackupSettingsView;
    remoteConfirmed: boolean;
    busy: boolean;
    save: (
        revision: number,
        changes: BackupChanges,
    ) => Promise<BackupSettingsView>;
    reload: () => Promise<BackupSettingsView>;
    onDirtyChange: (dirty: boolean) => void;
};

/** Keeps pending edits tied to their original server revision until a reload or successful save. */
export const BackupSettingsEditor = ({
    settings,
    remoteConfirmed,
    busy,
    save,
    reload,
    onDirtyChange,
}: BackupSettingsEditorProps): ReactElement => {
    const [snapshot, setSnapshot] = useState(settings);
    const [draft, setDraft] = useState<BackupChanges>({});
    const [conflict, setConflict] = useState(false);
    const [error, setError] = useState("");
    const [reloading, setReloading] = useState(false);
    const inFlight = useRef(false);

    const values = { ...snapshot, ...draft };
    const stale = conflict || snapshot.revision !== settings.revision;
    const disabled = busy || reloading;

    // Remote uploads need encryption, and enabling them needs a confirmed entitlement
    const canSave =
        !disabled &&
        !stale &&
        Object.keys(draft).length > 0 &&
        (!values.remote || values.encryption) &&
        (draft.remote !== true || remoteConfirmed);

    /**
     * Keeps the parent job controls in sync with pending edits.
     *
     * @param next - The complete draft patch relative to the current snapshot.
     */
    const updateDraft = (next: BackupChanges): void => {
        setDraft(next);
        onDirtyChange(Object.keys(next).length > 0);
    };

    /**
     * Records a toggle change, dropping it from the patch when it matches the snapshot.
     *
     * @param key - The backup setting being edited.
     * @param value - The new value of the toggle.
     */
    const changeSetting = (key: keyof BackupChanges, value: boolean): void => {
        const next = { ...draft, [key]: value };
        if (value === snapshot[key]) delete next[key];

        updateDraft(next);
    };

    /** Saves a valid draft and preserves it when the server cannot confirm the update. */
    const submit = async (): Promise<void> => {
        if (inFlight.current || !canSave) return;

        inFlight.current = true;
        setError("");

        try {
            // Clear the draft only after the server accepts it
            setSnapshot(await save(snapshot.revision, draft));
            updateDraft({});
        } catch (cause) {
            // Require a refresh if the revision conflicts or the server outcome is uncertain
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
    };

    /** Reloads the server snapshot and keeps draft fields that are still editable. */
    const refresh = async (): Promise<void> => {
        if (inFlight.current) return;

        inFlight.current = true;
        setReloading(true);
        setError("");

        try {
            const latest = await reload();

            // Drop overrides for fields that are now controlled by the server environment
            const editableDraft = { ...draft };
            for (const key of latest.environmentKeys) delete editableDraft[key];

            setSnapshot(latest);
            updateDraft(editableDraft);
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
    };

    return (
        <div className="space-y-4">
            <BackupSettingsFields
                settings={snapshot}
                values={values}
                remoteConfirmed={remoteConfirmed}
                disabled={disabled}
                onChange={changeSetting}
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
