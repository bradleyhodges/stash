import Link from "next/link";

import type {
    BackupChanges,
    BackupSettingsView,
} from "@/lib/instance-services/contracts";

import { ToggleRow } from "../../shared/toggle-row";

export function BackupSettingsFields({
    settings,
    values,
    remoteConfirmed,
    disabled,
    onChange,
}: {
    settings: BackupSettingsView;
    values: Pick<BackupSettingsView, "encryption" | "remote">;
    remoteConfirmed: boolean;
    disabled: boolean;
    onChange: (key: keyof BackupChanges, value: boolean) => void;
}) {
    const encryptionManaged = settings.environmentKeys.includes("encryption");
    const remoteManaged = settings.environmentKeys.includes("remote");
    const encryption = encryptionManaged
        ? settings.encryption
        : values.encryption;
    const remote = remoteManaged ? settings.remote : values.remote;

    return (
        <>
            <ToggleRow
                label="Encrypt backups"
                description={`Protect the full archive with your recovery key. ${encryptionManaged ? "Managed by the server environment." : "Encryption is enabled by default."}`}
                checked={encryption}
                onChange={(value) => onChange("encryption", value)}
                disabled={disabled || encryptionManaged}
            />
            {!encryption && (
                <p
                    role="status"
                    className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-100"
                >
                    Encryption is off. Anyone with the archive can access its
                    data, credentials and original application encryption key.
                    Store and transfer these archives securely.
                </p>
            )}
            <ToggleRow
                label="Remote backups"
                description={`Upload a copy after the local backup completes. Requires the confirmed Stash Pro remote-backups feature. ${remoteManaged ? "Managed by the server environment." : ""}`}
                checked={remote}
                onChange={(value) => onChange("remote", value)}
                disabled={
                    disabled || remoteManaged || (!remote && !remoteConfirmed)
                }
            />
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
        </>
    );
}
