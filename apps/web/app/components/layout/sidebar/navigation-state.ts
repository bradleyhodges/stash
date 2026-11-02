interface NavigationItemLike {
    href?: string | null;
}

const normalizePath = (value: string) => {
    const path = value.trim();

    if (!path || path === "/") {
        return "/";
    }

    return path.endsWith("/") ? path.slice(0, -1) : path;
};

const pathMatchesHref = (pathname: string, href: string) => {
    const normalizedPathname = normalizePath(pathname);
    const normalizedHref = normalizePath(href);

    return (
        normalizedPathname === normalizedHref ||
        normalizedPathname.startsWith(`${normalizedHref}/`)
    );
};

export const getActiveNavigationHref = (
    pathname: string,
    items: readonly NavigationItemLike[],
) => {
    let activeHref: string | null = null;

    for (const item of items) {
        const href = typeof item.href === "string" ? item.href : null;

        if (!href || !pathMatchesHref(pathname, href)) {
            continue;
        }

        if (!activeHref || normalizePath(href).length > activeHref.length) {
            activeHref = normalizePath(href);
        }
    }

    return activeHref;
};
