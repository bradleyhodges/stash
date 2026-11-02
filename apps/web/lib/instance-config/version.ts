import "server-only";

import { configuredFetch } from "@repo/network";

import { version as installedVersion } from "../../../../package.json";

export type VersionStatus = { installedVersion: string } & (
    | { status: "disabled" | "unavailable" }
    | {
          status: "current" | "update_available";
          latestVersion: string;
          releaseUrl: string;
      }
);
let cache: { expires: number; data: VersionStatus } | undefined;
let pending: Promise<VersionStatus> | undefined;
const repository = "https://github.com/bradleyhodges/stash";

/** Compare stable release versions; never suggest downgrading a newer local build. */
export function newerRelease(current: string, latest: string) {
    const parse = (value: string) =>
        /^v?\d+\.\d+\.\d+$/.test(value)
            ? value.replace(/^v/, "").split(".").map(Number)
            : null;
    const left = parse(current),
        right = parse(latest);
    if (!left || !right) return false;
    for (let index = 0; index < 3; index++) {
        if (right[index] !== left[index]) return right[index] > left[index];
    }

    return false;
}

/** At most one public release lookup per hour per process; disabling makes no network request. */
export async function checkInstanceVersion(
    enabled: boolean,
): Promise<VersionStatus> {
    if (!enabled) return { installedVersion, status: "disabled" };
    if (cache && cache.expires > Date.now()) return cache.data;
    if (!pending)
        pending = (async (): Promise<VersionStatus> => {
            try {
                const response = await configuredFetch(
                    "https://api.github.com/repos/bradleyhodges/stash/releases/latest",
                    {
                        headers: { Accept: "application/vnd.github+json" },
                        redirect: "error",
                        signal: AbortSignal.timeout(5000),
                        cache: "no-store",
                    },
                );
                if (!response.ok) {
                    await response.body?.cancel();
                    throw new Error("Release unavailable");
                }
                const reader = response.body?.getReader();
                if (!reader) throw new Error("Missing release");
                const chunks: Uint8Array[] = [];
                let length = 0;
                try {
                    for (;;) {
                        const part = await reader.read();
                        if (part.done) break;
                        length += part.value.byteLength;
                        if (length > 128_000)
                            throw new Error("Release too large");
                        chunks.push(part.value);
                    }
                } finally {
                    await reader.cancel();
                    reader.releaseLock();
                }
                const release: unknown = JSON.parse(
                    Buffer.concat(chunks).toString("utf8"),
                );
                if (
                    !release ||
                    typeof release !== "object" ||
                    !("tag_name" in release) ||
                    typeof release.tag_name !== "string" ||
                    !/^v?\d+\.\d+\.\d+$/.test(release.tag_name)
                )
                    throw new Error("Invalid release");

                return {
                    installedVersion,
                    status: newerRelease(installedVersion, release.tag_name)
                        ? "update_available"
                        : "current",
                    latestVersion: release.tag_name.replace(/^v/, ""),
                    releaseUrl: `${repository}/releases/tag/${encodeURIComponent(release.tag_name)}`,
                };
            } catch {
                return { installedVersion, status: "unavailable" };
            }
        })()
            .then((data) => {
                cache = {
                    data,
                    expires:
                        Date.now() +
                        (data.status === "unavailable" ? 300_000 : 3_600_000),
                };

                return data;
            })
            .finally(() => {
                pending = undefined;
            });

    return pending;
}
