"use client";

import { SidebarFooter as BaseSidebarFooter } from "@repo/design-system/components/kumo/components/sidebar";
import { capitalFirstChar } from "@repo/design-system/lib/utils";
import Link from "next/link";
import { useState } from "react";
import { version as installedVersion } from "../../../../../../package.json";
import { WhatsNewReopen } from "../../settings/application/whats-new/reopen";

const VERSION_BRANCH = capitalFirstChar(
    installedVersion.split("-")[1] ?? "stable",
);

export const SidebarFooter = () => {
    const [whatsNewOpen, setWhatsNewOpen] = useState(false);

    return (
        <BaseSidebarFooter className="border-none">
            <WhatsNewReopen
                open={whatsNewOpen}
                onOpenChange={setWhatsNewOpen}
            >
                <Link
                    role="button"
                    tabIndex={0}
                    className="mx-2 flex items-center gap-1 rounded-lg bg-gray-100 px-3 py-2 text-gray-900 text-xs ring-1 ring-gray-300 transition duration-300 hover:bg-gray-200/70 dark:bg-gray-900 dark:text-gray-300 dark:ring-gray-700 hover:dark:bg-gray-800"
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
                        stroke-width="1.5"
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
                            Stash {VERSION_BRANCH}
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
