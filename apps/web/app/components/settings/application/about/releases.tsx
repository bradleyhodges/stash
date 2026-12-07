"use client";

import dayjs from "@repo/dayjs";
import { Badge } from "@repo/design-system/components/badge";
import { Button } from "@repo/design-system/components/button";
import { Spinner } from "@repo/design-system/components/spinner";
import { IconBookmarkEdit, IconX } from "@tabler/icons-react";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import type { ReactElement } from "react";
import { z } from "zod";
import { useInstanceVersion } from "@/lib/instance-config/client";
import type { GitHubReleasesResponse } from "@/lib/instance-config/github-release-api-types";

const RELEASES_LOOKUP_URL =
    "https://api.github.com/repos/bradleyhodges/stash/releases";

const DISPLAY_RELEASES_SCHEMA = z.array(
    z.object({
        id: z.number(),
        tag_name: z.string(),
        created_at: z.string(),
        html_url: z.url({ protocol: /^https$/ }),
    }),
);

/**
 * Loads the release list alongside the installed build and highlights both current and
 * latest releases.
 */
export const AboutReleases = (): ReactElement => {
    const versionQuery = useInstanceVersion(true);
    const { data, error, isPending } = useQuery({
        queryKey: ["github-releases"],
        queryFn: fetchReleases,
        retry: false,
    });

    // Keep the installed release distinct from the latest available release
    const latestRelease = data?.[0];
    const currentRelease = data?.find(
        (release) =>
            release.tag_name?.replace("v", "") ===
            versionQuery.data?.installedVersion,
    );

    if (isPending || versionQuery.isPending)
        return (
            <div className="flex min-h-42 w-full items-center justify-center rounded-xl border border-gray-300/20 bg-accent/50">
                <p role="status" className="flex flex-col items-center gap-3">
                    <Spinner className="size-6 text-gray-500" weight={2} />

                    <span className="text-sm font-medium text-gray-500">
                        Fetching releases…
                    </span>
                </p>
            </div>
        );

    if (error)
        return (
            <div className="flex min-h-42 w-full items-center justify-center rounded-xl border border-red-500/20 bg-red-600/10">
                <p role="alert" className="flex flex-col items-center gap-3">
                    <IconX className="size-6 text-red-500" />

                    <span className="text-sm font-medium text-red-800">
                        Failed to fetch releases
                    </span>

                    <span className="text-xs text-red-800/80">
                        {error?.message}
                    </span>
                </p>
            </div>
        );

    return (
        <div className="space-y-3">
            {data?.map((release) => (
                <div
                    key={release.id}
                    className="flex w-full flex-col space-y-3 rounded-md bg-gray-100 px-4 py-2 text-gray-900 ring-1 ring-gray-300/80 sm:flex-row sm:space-y-0 sm:space-x-3 dark:bg-gray-800 dark:text-gray-300 dark:shadow-md dark:ring-gray-700"
                >
                    <div className="flex w-full items-center justify-center space-x-2 truncate sm:justify-start">
                        <span className="flex flex-row items-center truncate text-lg font-semibold">
                            <span className="mr-2 w-24 shrink-0 text-xs font-normal whitespace-nowrap">
                                {dayjs(release.created_at).fromNow()}
                            </span>
                            Release {release.tag_name}
                        </span>

                        {latestRelease?.id === release.id && (
                            <Badge className="bg-green-600 font-semibold text-white dark:bg-green-950 dark:text-green-300">
                                Latest
                            </Badge>
                        )}

                        {currentRelease?.id === release.id && (
                            <Badge className="bg-blue-600 font-semibold text-white dark:bg-blue-950 dark:text-blue-300">
                                Current
                            </Badge>
                        )}
                    </div>

                    <Link href={release.html_url} target="_blank">
                        <Button variant="secondary">
                            <span className="flex items-center gap-2">
                                <IconBookmarkEdit
                                    stroke={2}
                                    className="size-5"
                                />

                                <span>Changelog</span>
                            </span>
                        </Button>
                    </Link>
                </div>
            ))}
        </div>
    );
};

type DisplayRelease = Pick<
    GitHubReleasesResponse[number],
    "id" | "tag_name" | "created_at" | "html_url"
>;

/**
 * Loads the public GitHub releases shown on the About tab.
 *
 * @returns The release records returned by GitHub.
 *
 * @throws If the request fails or the response cannot be decoded.
 */
const fetchReleases = async (): Promise<DisplayRelease[]> => {
    const response = await fetch(RELEASES_LOOKUP_URL, {
        headers: { Accept: "application/vnd.github+json" },
    });
    if (!response.ok)
        throw new Error(response.statusText || "Failed to fetch releases");

    // Validate the remote fields used for display and navigation before caching them
    const releases: unknown = await response.json();

    return DISPLAY_RELEASES_SCHEMA.parse(releases);
};
