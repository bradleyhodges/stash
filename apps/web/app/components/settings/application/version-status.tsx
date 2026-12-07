"use client";

import { Badge } from "@repo/design-system/components/badge";
import Link from "next/link";
import type { ReactElement } from "react";
import { useVersion } from "@/app/hooks/queries/use-version";
import { FieldLayout } from "../../wealth/forms/field-layout";

/**
 * Reports build information and update status once the version query resolves.
 *
 * @param props - Whether version checks are enabled.
 */
export const VersionStatus = ({
    enabled,
}: {
    enabled: boolean;
}): ReactElement => {
    const { data, isPending, error } = useVersion();

    if (isPending)
        return (
            <p role="status" className="text-sm text-kumo-subtle">
                Checking version information…
            </p>
        );

    if (!data || error)
        return (
            <p className="text-sm text-kumo-subtle">
                Version information is currently unavailable.
            </p>
        );

    const version = data;

    return (
        <FieldLayout
            orientation="horizontal"
            id="version-status"
            label="Installed version"
        >
            <div className="flex flex-row items-center gap-1">
                <span className="monospace rounded-md bg-kumo-tint px-2 py-1 leading-none font-medium">
                    {version.installedVersion}
                </span>

                {!enabled ||
                version.status === "disabled" ? undefined : version.status ===
                  "unavailable" ? (
                    <Link
                        href="https://github.com/bradleyhodges/stash/releases"
                        target="_blank"
                    >
                        <Badge className="bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300">
                            Update check failed
                        </Badge>
                    </Link>
                ) : version.status === "current" ? (
                    <Link
                        href="https://github.com/bradleyhodges/stash/releases"
                        target="_blank"
                    >
                        <Badge className="bg-green-50 text-green-700 dark:bg-green-950 dark:text-green-300">
                            Up to date
                        </Badge>
                    </Link>
                ) : (
                    "releaseUrl" in version && (
                        <Link href={version.releaseUrl} target="_blank">
                            <Badge className="bg-purple-50 text-purple-700 dark:bg-purple-950 dark:text-purple-300">
                                Update available
                            </Badge>
                        </Link>
                    )
                )}
            </div>
        </FieldLayout>
    );
};
