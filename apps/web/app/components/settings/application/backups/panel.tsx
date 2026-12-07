import { cn } from "@repo/design-system/lib/utils";
import type { ReactElement, ReactNode } from "react";
import styles from "../../../wealth/shared/workspace-motion.module.css";
import { ConfigSectionContent, ConfigSectionHeader } from "../config-section";

type BackupPanelLayoutProps = {
    proRefreshFailed: boolean;
    className?: string;
    children: ReactNode;
};

export const BackupPanelLayout = ({
    proRefreshFailed,
    className,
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
            {proRefreshFailed && (
                <p role="status" className="mb-4 text-sm text-kumo-subtle">
                    Pro status could not be refreshed. Any previously confirmed
                    remote-backup feature is retained.
                </p>
            )}

            <div className={className}>{children}</div>
        </ConfigSectionContent>
    </div>
);
