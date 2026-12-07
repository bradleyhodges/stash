"use client";

import IconBlack from "@repo/design-system/branding/stash/icon@black.svg";
import IconColour from "@repo/design-system/branding/stash/icon@colour.svg";
import IconWhite from "@repo/design-system/branding/stash/icon@white.svg";
import ProBadgeColour from "@repo/design-system/branding/stash/pro-badge@colour.svg";
import WordmarkColour from "@repo/design-system/branding/stash/wordmark@black.svg";
import WordmarkWhite from "@repo/design-system/branding/stash/wordmark@white.svg";
import Image from "next/image";
import type { JSX } from "react";
import { useInstanceEntitlements } from "@/lib/instance-services/entitlements";

/** Keep the established branding while deriving membership from the core's confirmed identity. */
export const InstanceBrand = (): JSX.Element => {
    const { data } = useInstanceEntitlements();
    const confirmed = data?.confirmed === true;

    return (
        <div className="flex items-center gap-1">
            <Image
                src={confirmed ? IconBlack : IconColour}
                className="pointer-events-none h-5 w-auto shrink-0 grow-0 select-none dark:hidden"
                aria-hidden={true}
                alt=""
            />

            <Image
                src={IconWhite}
                className="pointer-events-none hidden h-5 w-auto shrink-0 grow-0 select-none dark:block"
                aria-hidden={true}
                alt=""
            />

            <Image
                src={WordmarkColour}
                className="pointer-events-none h-5 w-auto shrink-0 grow-0 select-none dark:hidden"
                alt="Stash"
                aria-hidden={true}
            />

            <Image
                src={WordmarkWhite}
                className="pointer-events-none hidden h-5 w-auto shrink-0 grow-0 select-none dark:block"
                alt="Stash"
                aria-hidden={true}
            />

            {confirmed && (
                <Image
                    src={ProBadgeColour}
                    className="pointer-events-none mt-0.5 ml-0.5 h-5.5 w-auto shrink-0 grow-0 drop-shadow-md drop-shadow-primary/20 select-none"
                    alt="Pro"
                    aria-hidden={true}
                />
            )}
        </div>
    );
};
