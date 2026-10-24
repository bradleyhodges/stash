import type { InstanceConfigState } from "@repo/database/instance-config";
import Link from "@/lib/link";
import { FieldLayout } from "../../wealth/forms/field-layout";
import { AboutReleases } from "./about-releases";
import { AboutVars } from "./about-vars";
import {
    ConfigSectionContent,
    ConfigSectionFields,
    ConfigSectionHeader,
    ConfigSubsectionHeader,
} from "./config-section";
import { VersionStatus } from "./version-status";
import { WhatsNewReopen } from "./whats-new/reopen";

export function AboutPanel({ config }: { config: InstanceConfigState }) {
    return (
        <>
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
                        id="help-link"
                        label="Documentation"
                    >
                        <Link href="https://docs.usestash.net" target="_blank">
                            https://docs.usestash.net
                        </Link>
                    </FieldLayout>

                    <FieldLayout
                        orientation="horizontal"
                        id="help-link"
                        label="GitHub issues"
                    >
                        <Link
                            href="https://github.com/bradleyhodges/stash/issues"
                            target="_blank"
                        >
                            https://github.com/bradleyhodges/stash/issues
                        </Link>
                    </FieldLayout>
                </ConfigSectionFields>

                <ConfigSubsectionHeader title="Releases" />
                <WhatsNewReopen />
                <AboutReleases />
            </ConfigSectionContent>
        </>
    );
}
