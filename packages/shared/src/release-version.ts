const VERSION_PATTERN = /^(\d+)\.(\d+)\.(\d+)(?:-([a-zA-Z]+)(?:\.(\d+))?)?$/;

const PRERELEASE_PATTERN = /-(alpha|beta|rc|next|dev|canary)\.?\d*$/i;

const PRERELEASE_ORDER: Readonly<Record<string, number>> = {
    dev: 0,
    canary: 1,
    alpha: 2,
    beta: 3,
    rc: 4,
    next: 5,
};

export interface ParsedVersion {
    major: number;
    minor: number;
    patch: number;
    prerelease: string | null;
    prereleaseNum: number | null;
    isPrerelease: boolean;
}

/**
 * Converts Git tags and build versions to the form used in release-note filenames.
 *
 * @param version - A version with optional surrounding whitespace and a leading `v`.
 *
 * @returns The version without that whitespace or prefix.
 */
export const normalizeVersion = (version: string): string =>
    version.trim().replace(/^v/, "");

/**
 * Parses stable versions and versions with a prerelease name and optional numeric suffix.
 *
 * @param version - A build version or release tag such as `v1.4.0-rc.1`.
 *
 * @returns The parsed version components or a zeroed version for unrecognized text.
 */
export const parseVersion = (version: string): ParsedVersion => {
    const match = VERSION_PATTERN.exec(normalizeVersion(version));

    // Keep malformed build metadata comparable through the historical zero-version fallback
    if (!match)
        return {
            major: 0,
            minor: 0,
            patch: 0,
            prerelease: null,
            prereleaseNum: null,
            isPrerelease: false,
        };

    const [, major = "0", minor = "0", patch = "0", prerelease, prereleaseNum] =
        match;

    return {
        major: parseInt(major, 10),
        minor: parseInt(minor, 10),
        patch: parseInt(patch, 10),
        prerelease: prerelease ?? null,
        prereleaseNum: prereleaseNum ? parseInt(prereleaseNum, 10) : null,
        isPrerelease: !!prerelease,
    };
};

/**
 * Identifies a pre-1.0 Stash release, including an unsuffixed Git tag.
 *
 * @param version - The build version or tag to check.
 *
 * @returns Whether the version is a valid zero-major Stash release.
 */
export const isAlphaRelease = (version: string): boolean =>
    VERSION_PATTERN.exec(normalizeVersion(version))?.[1] === "0";

/**
 * Identifies alpha releases and builds with a recognised prerelease suffix.
 *
 * @param version - The build version or tag to check.
 *
 * @returns Whether Stash treats the version as a prerelease.
 */
export const isPrerelease = (version: string): boolean =>
    isAlphaRelease(version) ||
    PRERELEASE_PATTERN.test(normalizeVersion(version));

/**
 * Removes the prerelease suffix to find the associated release-note version.
 *
 * @param version - A build version or Git tag, optionally with a suffix.
 *
 * @returns The normalized text before the first dash.
 */
export const getBaseVersion = (version: string): string =>
    normalizeVersion(version).replace(/-.*$/, "");

/**
 * Orders versions by their numeric version, then by release channel and build number.
 *
 * @param a - The first version or build tag.
 * @param b - The second version or build tag.
 *
 * @returns `1` if the first version is newer, `-1` if it is older, or `0` if they compare equally.
 */
export const compareVersions = (a: string, b: string): number => {
    const left = parseVersion(a);
    const right = parseVersion(b);

    if (left.major !== right.major) return left.major > right.major ? 1 : -1;
    if (left.minor !== right.minor) return left.minor > right.minor ? 1 : -1;
    if (left.patch !== right.patch) return left.patch > right.patch ? 1 : -1;

    // Stable builds follow all prereleases with the same major, minor and patch numbers
    if (!left.isPrerelease && !right.isPrerelease) return 0;
    if (!left.isPrerelease && right.isPrerelease) return 1;
    if (left.isPrerelease && !right.isPrerelease) return -1;

    // Keep the beta precedence for unfamiliar prerelease names
    const orderA = PRERELEASE_ORDER[left.prerelease?.toLowerCase() ?? ""] ?? 3;
    const orderB = PRERELEASE_ORDER[right.prerelease?.toLowerCase() ?? ""] ?? 3;
    if (orderA !== orderB) return orderA > orderB ? 1 : -1;

    const numA = left.prereleaseNum ?? 0;
    const numB = right.prereleaseNum ?? 0;
    if (numA !== numB) return numA > numB ? 1 : -1;

    return 0;
};

export const isNewerVersion = (latest: string, current: string): boolean =>
    compareVersions(latest, current) > 0;
