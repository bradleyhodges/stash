import type { InstanceConfigState } from "@repo/database/instance-config";
import { cn } from "@repo/design-system/lib/utils";
import type { ReactElement } from "react";
import Link from "@/lib/link";
import { FieldLayout } from "../../../wealth/forms/field-layout";
import styles from "../../../wealth/shared/workspace-motion.module.css";
import {
    ConfigSectionContent,
    ConfigSectionFields,
    ConfigSubsectionHeader,
} from "../config-section";
import { VersionStatus } from "../version-status";
import { AboutReleases } from "./releases";
import { AboutVars } from "./variables";

export const AboutPanel = ({
    config,
}: {
    config: InstanceConfigState;
}): ReactElement => {
    return (
        <div
            className={cn("mt-0! space-y-4 p-0!", styles.section)}
            data-slot="panel"
        >
            <ConfigSubsectionHeader title="About Stash" />

            <ConfigSectionContent>
                <ConfigSectionFields>
                    <VersionStatus
                        enabled={config.values.is_version_check_enabled}
                    />

                    <AboutVars />
                </ConfigSectionFields>

                <ConfigSubsectionHeader title="Getting help" />

                <ConfigSectionFields>
                    <FieldLayout
                        orientation="horizontal"
                        id="help-documentation"
                        label="Documentation"
                    >
                        <Link
                            id="help-documentation"
                            href="https://docs.usestash.net"
                            target="_blank"
                        >
                            https://docs.usestash.net
                        </Link>
                    </FieldLayout>

                    <FieldLayout
                        orientation="horizontal"
                        id="help-github-issues"
                        label="GitHub issues"
                    >
                        <Link
                            id="help-github-issues"
                            href="https://github.com/bradleyhodges/stash/issues"
                            target="_blank"
                        >
                            https://github.com/bradleyhodges/stash/issues
                        </Link>
                    </FieldLayout>
                </ConfigSectionFields>

                <ConfigSubsectionHeader title="Releases" />

                <AboutReleases />
            </ConfigSectionContent>
        </div>
    );
};
