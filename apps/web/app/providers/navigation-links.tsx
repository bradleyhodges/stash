"use client";

import {
    type LinkComponentProps,
    LinkProvider,
} from "@repo/design-system/components/kumo/utils/link-provider";
import NextLink from "next/link";
import type { ReactNode, Ref } from "react";

function NavigationLink({
    href,
    to,
    ref,
    ...props
}: LinkComponentProps & { ref?: Ref<HTMLAnchorElement> }) {
    const destination = href ?? to;
    if (!destination) return <a {...props} ref={ref} href={destination} />;

    return (
        <NextLink {...props} ref={ref} href={destination} prefetch={false} />
    );
}

/** Keeps Kumo navigation within the mounted app and its account query cache. */
export function NavigationLinkProvider({ children }: { children: ReactNode }) {
    return <LinkProvider component={NavigationLink}>{children}</LinkProvider>;
}
