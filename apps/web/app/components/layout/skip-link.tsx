"use client";

import { usePathname, useSearchParams } from "next/navigation";
import type { ReactElement } from "react";

/** Move focus within the current view while preserving the tab or record in its fragment. */
export const SkipLink = (): ReactElement => {
    const pathname = usePathname();
    const search = useSearchParams().toString();

    return (
        <a
            href={`${pathname}${search ? `?${search}` : ""}#main-content`}
            data-skip-to-main=""
            className="skip-link"
            onClick={(event) => {
                // Modified clicks and copying the link use its full, filtered destination.
                if (
                    event.defaultPrevented ||
                    event.button !== 0 ||
                    event.altKey ||
                    event.ctrlKey ||
                    event.metaKey ||
                    event.shiftKey
                )
                    return;
                const main = document.getElementById("main-content");
                if (!main) return;
                event.preventDefault();
                main.focus({ preventScroll: true });
                main.scrollIntoView();
            }}
        >
            Skip to main content
        </a>
    );
};
