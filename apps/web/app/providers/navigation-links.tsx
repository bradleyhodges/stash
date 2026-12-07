"use client";

import {
    type LinkComponentProps,
    LinkProvider,
} from "@repo/design-system/lib/utils/link-provider";
import NextLink from "next/link";
import type { ReactElement, ReactNode, Ref } from "react";

/** Keeps design-system navigation in the mounted app and its account query cache. */
export const NavigationLinkProvider = ({
    children,
}: {
    children: ReactNode;
}): ReactElement => (
    <LinkProvider component={NavigationLink}>{children}</LinkProvider>
);

/** Routes destinations through Next Link without prefetching private pages. */
const NavigationLink = ({
    href,
    to,
    ref,
    ...props
}: LinkComponentProps & { ref?: Ref<HTMLAnchorElement> }): ReactElement => {
    const destination = href ?? to;
    if (!destination) return <a {...props} ref={ref} href={destination} />;

    return (
        <NextLink {...props} ref={ref} href={destination} prefetch={false} />
    );
};
