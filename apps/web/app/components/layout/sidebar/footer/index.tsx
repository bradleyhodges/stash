"use client";

import { SidebarFooter as BaseSidebarFooter } from "@repo/design-system/components/sidebar";
import { Spinner } from "@repo/design-system/components/spinner";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import type { JSX } from "react";
import { useState } from "react";
import type { BuildInfo } from "@/app/api/build-info/route";
import { version as installedVersion } from "../../../../../../../package.json";
import { WhatsNewReopen } from "../../../settings/application/whats-new/reopen";

export const SidebarFooter = (): JSX.Element => {
    const { data: buildInfo, isLoading } = useQuery<BuildInfo>({
        queryKey: ["build-info"],
        queryFn: ({ signal }) => load<BuildInfo>(`/api/build-info`, signal),
        staleTime: 30_000,
        placeholderData: (previous) => previous,
        retry: false,
    });
    const [whatsNewOpen, setWhatsNewOpen] = useState(false);

    return (
        <BaseSidebarFooter className="border-none">
            <WhatsNewReopen open={whatsNewOpen} onOpenChange={setWhatsNewOpen}>
                <Link
                    role="button"
                    tabIndex={0}
                    className="mx-2 flex items-center gap-1 rounded-lg bg-gray-100 px-3 py-2 text-xs text-gray-900 ring-1 ring-gray-300 transition duration-300 hover:bg-gray-200/70 dark:bg-gray-900 dark:text-gray-300 dark:ring-gray-700 hover:dark:bg-gray-800"
                    href="/settings/application#about"
                    prefetch={false}
                    onClick={(event) => {
                        event.preventDefault();
                        setWhatsNewOpen(true);
                    }}
                >
                    <svg
                        xmlns="http://www.w3.org/2000/svg"
                        fill="none"
                        viewBox="0 0 24 24"
                        strokeWidth="1.5"
                        stroke="currentColor"
                        aria-hidden="true"
                        data-slot="icon"
                        className="size-6"
                    >
                        <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            d="M21.75 17.25v-.228a4.5 4.5 0 0 0-.12-1.03l-2.268-9.64a3.375 3.375 0 0 0-3.285-2.602H7.923a3.375 3.375 0 0 0-3.285 2.602l-2.268 9.64a4.5 4.5 0 0 0-.12 1.03v.228m19.5 0a3 3 0 0 1-3 3H5.25a3 3 0 0 1-3-3m19.5 0a3 3 0 0 0-3-3H5.25a3 3 0 0 0-3 3m16.5 0h.008v.008h-.008v-.008Zm-3 0h.008v.008h-.008v-.008Z"
                        />
                    </svg>

                    <div className="flex min-w-0 flex-1 flex-col truncate px-2 last:pr-0">
                        <span className="font-bold">
                            Stash {isLoading ? <Spinner /> : buildInfo?.tag}
                        </span>

                        <span className="truncate">
                            <code className="bg-transparent p-0">
                                {installedVersion}
                            </code>
                        </span>
                    </div>
                </Link>
            </WhatsNewReopen>
        </BaseSidebarFooter>
    );
};

/**
 * Fetches current build metadata and turns a failed response into query feedback.
 *
 * @param url - The build information endpoint.
 * @param signal - Cancels the request when the query is disposed.
 *
 * @returns The successful response body.
 *
 * @throws An error containing the service's failure message.
 */
const load = async <T,>(url: string, signal: AbortSignal): Promise<T> => {
    const response = await fetch(url, { signal, cache: "no-store" });
    const body = await response.json();
    if (!response.ok)
        throw new Error(body.error || "Unable to load build info");

    return body as T;
};
