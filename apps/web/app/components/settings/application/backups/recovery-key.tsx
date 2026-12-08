import { Button } from "@repo/design-system/components/button";
import { IconDownload } from "@tabler/icons-react";
import type { ReactElement } from "react";
import type { BackupSettingsView } from "@/lib/instance-services/contracts";

type BackupRecoveryKeyProps = {
    settings: BackupSettingsView;
    busy: boolean;
    download: () => Promise<void>;
};

/** A key read failure leaves archive downloads available elsewhere in the panel. */
export const BackupRecoveryKey = ({
    settings,
    busy,
    download,
}: BackupRecoveryKeyProps): ReactElement => {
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
                </>
            )}
        </>
    );
};
