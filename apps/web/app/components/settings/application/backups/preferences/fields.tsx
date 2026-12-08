import { IconLockExclamation } from "@tabler/icons-react";
import Link from "next/link";
import type { ReactElement } from "react";
import type {
    BackupChanges,
    BackupSettingsView,
} from "@/lib/instance-services/contracts";
import { ToggleRow } from "../../../shared/toggle-row";

type BackupSettingsFieldsProps = {
    settings: BackupSettingsView;
    values: Pick<BackupSettingsView, "encryption" | "remote">;
    remoteConfirmed: boolean;
    disabled: boolean;
    onChange: (key: keyof BackupChanges, value: boolean) => void;
};

/**
 * Shows the effective backup settings and requires encryption and a confirmed entitlement
 * for remote copies.
 *
 * @param props - Saved preferences, the current draft and its update callback.
 */
export const BackupSettingsFields = ({
    settings,
    values,
    remoteConfirmed,
    disabled,
    onChange,
}: BackupSettingsFieldsProps): ReactElement => {
    // Server-managed values take precedence over any changes still present in the draft
    const encryptionManaged = settings.environmentKeys.includes("encryption");
    const remoteManaged = settings.environmentKeys.includes("remote");
    const encryption = encryptionManaged
        ? settings.encryption
        : values.encryption;
    const remote = remoteManaged ? settings.remote : values.remote;

    // Administrators can turn remote backups off even when uploads are paused
    const canEnableRemote = encryption && remoteConfirmed;

    const encryptionDescription = encryptionManaged
        ? "Managed by the server environment."
        : "Encryption is enabled by default.";
    const remoteDescription =
        "Upload a copy after the local backup completes. Requires encryption and the Stash Pro remote-backups feature.";
    const remoteManagementNote = remoteManaged
        ? "Managed by the server environment."
        : "";

    return (
        <div>
            {!encryption && (
                <p
                    role="status"
                    className="m-2 gap-2 rounded-lg border border-amber-300/60 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-100"
                >
                    <IconLockExclamation
                        className="mb-1.5 -ml-0.5 size-5"
                        stroke={2.5}
                    />
                    <span className="font-bold">Encryption is turned off.</span>{" "}
                    Anyone with the archive can access its data, credentials and
                    original application encryption key. Store and transfer
                    these archives securely.
                </p>
            )}

            <ToggleRow
                label="Encrypt backups"
                description={`Protect the full archive with your recovery key. ${encryptionDescription}`}
                checked={encryption}
                onChange={(value: boolean) => onChange("encryption", value)}
                disabled={disabled || encryptionManaged}
                containerClassName="px-4 [&_[data-slot='description']]:text-xs [&_[data-slot='description']]:leading-4"
            />

            <ToggleRow
                label="Remote backups"
                description={`${remoteDescription} ${remoteManagementNote}`}
                checked={remote}
                onChange={(value: boolean) => onChange("remote", value)}
                disabled={
                    disabled || remoteManaged || (!remote && !canEnableRemote)
                }
                containerClassName="px-4 [&_[data-slot='description']]:text-xs [&_[data-slot='description']]:leading-4"
            />

            {remote && !encryption && (
                <p
                    role="status"
                    className="px-4 py-2.5 text-sm text-kumo-subtle"
                >
                    Remote uploads are paused while encryption is off. Local
                    backups can still run. Enable encryption to resume uploads.
                </p>
            )}

            {!remoteConfirmed && (
                <p className="text-sm text-kumo-subtle">
                    Remote backups have not been confirmed for this instance.{" "}
                    <Link
                        href="/settings/application#pro"
                        className="underline underline-offset-4"
                    >
                        View Stash Pro
                    </Link>
                    . Local backups remain available.
                </p>
            )}
        </div>
    );
};
