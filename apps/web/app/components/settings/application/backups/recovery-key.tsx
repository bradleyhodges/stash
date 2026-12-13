import { Button } from "@repo/design-system/components/button";
import { Checkbox } from "@repo/design-system/components/checkbox";
import { IconDownload } from "@tabler/icons-react";
import { type ReactElement, useId } from "react";
import type { BackupSettingsView } from "@/lib/instance-services/contracts";

type BackupRecoveryKeyProps = {
    settings: BackupSettingsView;
    busy: boolean;
    download: () => Promise<void>;
    confirmed: boolean;
    onConfirm: (checked: boolean) => void;
};

/** A key read failure leaves archive downloads available elsewhere in the panel. */
export const BackupRecoveryKey = ({
    settings,
    busy,
    download,
    confirmed,
    onConfirm,
}: BackupRecoveryKeyProps): ReactElement => {
    const labelId = useId();

    return (
        <>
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
                        Your recovery key unlocks your encrypted backups, so
                        keep it secure, store it separately from your backups,
                        and never share it with anyone.
                    </p>

                    <Button
                        variant="secondary"
                        disabled={busy}
                        onClick={download}
                        className="w-full items-center justify-center"
                        icon={IconDownload}
                    >
                        {settings.recoveryKeyId
                            ? "Download recovery key"
                            : "Generate and download recovery key"}
                    </Button>

                    {settings.encryption && settings.recoveryKeyId && (
                        <label
                            htmlFor={labelId}
                            className="mt-3 flex cursor-pointer items-start gap-2 text-sm"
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
