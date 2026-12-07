/**
 * Selects the most specific destination applicable to the current route.
 *
 * @param pathname - The current route.
 * @param items - The sidebar's candidate destinations.
 *
 * @returns The longest matching destination, if one exists.
 */
export const getActiveNavigationHref = (
    pathname: string,
    items: readonly NavigationItemLike[],
): string | null => {
    let activeHref: string | null = null;

    for (const item of items) {
        const href = typeof item.href === "string" ? item.href : null;

        if (!href || !pathMatchesHref(pathname, href)) continue;

        if (!activeHref || normalizePath(href).length > activeHref.length)
            activeHref = normalizePath(href);
    }

    return activeHref;
};

interface NavigationItemLike {
    href?: string | null;
}

/**
 * Gives root and trailing-slash variants a consistent form for matching.
 *
 * @param value - A navigation path to normalize.
 *
 * @returns The path without surrounding spaces or a trailing slash, with root retained.
 */
const normalizePath = (value: string): string => {
    const path = value.trim();

    if (!path || path === "/") return "/";

    return path.endsWith("/") ? path.slice(0, -1) : path;
};

/**
 * Matches a destination or its nested routes on path-segment boundaries.
 *
 * @param pathname - The current route.
 * @param href - The navigation item's destination.
 *
 * @returns Whether the item applies to the route.
 */
const pathMatchesHref = (pathname: string, href: string): boolean => {
    const normalizedPathname = normalizePath(pathname);
    const normalizedHref = normalizePath(href);

    return (
        normalizedPathname === normalizedHref ||
        normalizedPathname.startsWith(`${normalizedHref}/`)
    );
};
