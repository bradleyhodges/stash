import { useInstanceVersion } from "@/lib/instance-config/client";
import { TextLink } from "../../wealth/shared/text-link";

export function VersionStatus({ enabled }: { enabled: boolean }) {
    const query = useInstanceVersion(enabled);

    if (query.isPending)
        return (
            <p role="status" className="text-kumo-subtle text-sm">
                Checking version information…
            </p>
        );

    if (!query.data || query.error)
        return (
            <p className="text-kumo-subtle text-sm">
                Version information is currently unavailable.
            </p>
        );

    const version = query.data;

    return (
        <p className="text-kumo-subtle text-sm">
            Installed version {version.installedVersion}.{" "}
            {!enabled || version.status === "disabled"
                ? "Release checks are disabled."
                : version.status === "unavailable"
                  ? "The latest release could not be checked."
                  : version.status === "current"
                    ? "No newer release is available."
                    : "releaseUrl" in version && (
                          <TextLink href={version.releaseUrl}>
                              View version {version.latestVersion}
                          </TextLink>
                      )}
        </p>
    );
}
