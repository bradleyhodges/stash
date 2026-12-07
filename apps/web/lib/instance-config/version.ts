import "server-only";

import { configuredFetch } from "@repo/network";
import { version as installedVersion } from "../../../../package.json";

const LATEST_RELEASE_URL =
    "https://api.github.com/repos/bradleyhodges/stash/releases/latest";

const RELEASE_PAGE_URL = "https://github.com/bradleyhodges/stash/releases/tag";
const RELEASE_MEDIA_TYPE = "application/vnd.github+json";
const RELEASE_TIMEOUT_MS = 5_000;
const MAX_RELEASE_BYTES = 128_000;
const RELEASE_CACHE_MS = 3_600_000;
const UNAVAILABLE_CACHE_MS = 300_000;
const STABLE_VERSION_PATTERN = /^v?\d+\.\d+\.\d+$/;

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

/**
 * Reports the installed version and coalesces concurrent public release checks.
 *
 * @param enabled - Whether the instance permits checking for newer releases.
 *
 * @returns A disabled, unavailable, current or update-available status.
 */
export const checkInstanceVersion = async (
    enabled: boolean,
): Promise<VersionStatus> => {
    if (!enabled) return { installedVersion, status: "disabled" };
    if (cache && cache.expires > Date.now()) return cache.data;
    if (pending) return pending;

    // Cache successful results longer than transient failures to limit provider traffic
    pending = fetchLatestRelease()
        .then((data) => {
            cache = {
                data,
                expires:
                    Date.now() +
                    (data.status === "unavailable"
                        ? UNAVAILABLE_CACHE_MS
                        : RELEASE_CACHE_MS),
            };

            return data;
        })
        .finally(() => {
            pending = undefined;
        });

    return pending;
};

/**
 * Compares three-part stable releases in descending significance.
 *
 * @param current - The installed version.
 * @param latest - The provider's latest stable version.
 *
 * @returns Whether the provider version is strictly newer.
 */
export const newerRelease = (current: string, latest: string): boolean => {
    const left = parseStableVersion(current);
    const right = parseStableVersion(latest);
    if (!left || !right) return false;

    for (let index = 0; index < 3; index++)
        if (right[index] !== left[index]) return right[index] > left[index];

    return false;
};

/**
 * Resolves the official public release through the configured instance network.
 *
 * @returns A version comparison or an unavailable status when the release cannot be validated.
 */
const fetchLatestRelease = async (): Promise<VersionStatus> => {
    try {
        // Restrict the lookup to the configured request policy and the expected origin
        const response = await configuredFetch(LATEST_RELEASE_URL, {
            headers: { Accept: RELEASE_MEDIA_TYPE },
            redirect: "error",
            signal: AbortSignal.timeout(RELEASE_TIMEOUT_MS),
            cache: "no-store",
        });
        if (!response.ok) {
            await response.body?.cancel();
            throw new Error("Release unavailable");
        }

        const release = await readRelease(response);
        if (
            !release ||
            typeof release !== "object" ||
            !("tag_name" in release) ||
            typeof release.tag_name !== "string" ||
            !STABLE_VERSION_PATTERN.test(release.tag_name)
        )
            throw new Error("Invalid release");

        // Build the release link from the validated tag and the official release page
        return {
            installedVersion,
            status: newerRelease(installedVersion, release.tag_name)
                ? "update_available"
                : "current",
            latestVersion: release.tag_name.replace(/^v/, ""),
            releaseUrl: `${RELEASE_PAGE_URL}/${encodeURIComponent(release.tag_name)}`,
        };
    } catch {
        return { installedVersion, status: "unavailable" };
    }
};

/**
 * Reads the bounded provider response before interpreting it as JSON.
 *
 * @param response - The response returned by the release endpoint.
 *
 * @returns The decoded body for the caller to validate.
 *
 * @throws {Error} If the body is missing, exceeds the byte limit or cannot be decoded.
 */
const readRelease = async (response: Response): Promise<unknown> => {
    const reader = response.body?.getReader();
    if (!reader) throw new Error("Missing release");

    const chunks: Uint8Array[] = [];
    let length = 0;
    try {
        for (;;) {
            const part = await reader.read();
            if (part.done) break;

            length += part.value.byteLength;
            if (length > MAX_RELEASE_BYTES)
                throw new Error("Release too large");

            chunks.push(part.value);
        }
    } finally {
        // Release the stream lock even when cancelling a failed stream rejects
        try {
            await reader.cancel();
        } finally {
            reader.releaseLock();
        }
    }

    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
};

const parseStableVersion = (version: string): number[] | null =>
    STABLE_VERSION_PATTERN.test(version)
        ? version.replace(/^v/, "").split(".").map(Number)
        : null;
