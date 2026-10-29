"use client";

import { usePathname } from "next/navigation";

/** Keep keyboard navigation on the current page when the document has a base URL. */
export function SkipLink() {
    const pathname = usePathname();

    return (
        <a
            href={`${pathname}#main-content`}
            className="skip-link"
            onClick={(event) => {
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
}
