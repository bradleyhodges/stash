import { Button } from "@repo/design-system/components/kumo/components/button";
import { cn } from "@repo/design-system/lib/utils";
import type { ReactElement, ReactNode } from "react";
import styles from "../../../wealth/shared/workspace-motion.module.css";
import { ConfigSectionContent, ConfigSectionHeader } from "../config-section";

type BackupPanelLayoutProps = {
    refreshDisabled: boolean;
    backupRefreshError: string | null;
    proRefreshFailed: boolean;
    onRefresh: () => void;
    children: ReactNode;
};

export const BackupPanelLayout = ({
    refreshDisabled,
    backupRefreshError,
    proRefreshFailed,
    onRefresh,
    children,
}: BackupPanelLayoutProps): ReactElement => (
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
                    disabled={refreshDisabled}
                    onClick={onRefresh}
                >
                    Refresh backups
                </Button>
            </div>

            {backupRefreshError && (
                <p role="alert" className="mb-4 text-sm">
                    {backupRefreshError}
                </p>
            )}

            {proRefreshFailed && (
                <p role="status" className="mb-4 text-sm text-kumo-subtle">
                    Pro status could not be refreshed. Any previously confirmed
                    remote-backup feature is retained.
                </p>
            )}

            {children}
        </ConfigSectionContent>
    </div>
);
