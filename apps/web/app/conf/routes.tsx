export const routes: Record<string, Route> = {
    transactions: {
        path: "/transactions",
        name: "Transactions",
        breadcrumb: "Transactions",
    },
    bills: {
        path: "/bills",
        name: "Bills calendar",
        breadcrumb: "Bills calendar",
    },
    budget: { path: "/budget", name: "Budget", breadcrumb: "Budget" },
    payees: { path: "/payees", name: "Payees", breadcrumb: "Payees" },
    income: { path: "/income", name: "Income", breadcrumb: "Income" },
    goals: { path: "/goals", name: "Goals", breadcrumb: "Goals" },
    settings: {
        path: "/settings/preferences",
        name: "Preferences",
        breadcrumb: "Preferences",
    },
    rules: {
        path: "/rules",
        name: "Transaction rules",
        breadcrumb: "Transaction rules",
    },
    property: { path: "/property", name: "Property", breadcrumb: "Property" },
    investments: {
        path: "/investments",
        name: "Investments",
        breadcrumb: "Investments",
    },
    assets: {
        path: "/assets",
        name: "Other assets",
        breadcrumb: "Other assets",
    },
    super: {
        path: "/super",
        name: "Superannuation",
        breadcrumb: "Superannuation",
    },
    vehicles: { path: "/vehicles", name: "Vehicles", breadcrumb: "Vehicles" },
    planning: {
        path: "/planning",
        name: "Planning & tax",
        breadcrumb: "Planning & tax",
    },
    liabilities: {
        path: "/liabilities",
        name: "Liabilities",
        breadcrumb: "Liabilities",
    },
    dashboard: { path: "/dashboard", name: "Overview", breadcrumb: "Overview" },
    accounts: { path: "/accounts", name: "Accounts", breadcrumb: "Accounts" },
    history: { path: "/history", name: "History", breadcrumb: "History" },
};
export type Route = {
    path: string;
    name: string;
    breadcrumb: string;
    icon?: React.ElementType;
    /**
     * Nested routes keyed by a human-friendly slug (e.g. "register", "edit")
     */
    children?: Record<string, Route>;
};

type RouteMatch = {
    route: Route;
    score: number;
    trail: Route[];
};

const normalizePath = (value: string) => {
    const path = value.trim();

    if (!path || path === "/") {
        return "/";
    }

    return path.endsWith("/") ? path.slice(0, -1) : path;
};

const routeMatchesPath = (pathname: string, routePath: string) => {
    const normalizedPathname = normalizePath(pathname);
    const normalizedRoutePath = normalizePath(routePath);

    return (
        normalizedPathname === normalizedRoutePath ||
        normalizedPathname.startsWith(`${normalizedRoutePath}/`)
    );
};

const collectRouteMatches = (
    pathname: string,
    tree: Record<string, Route>,
    trail: Route[] = [],
): RouteMatch[] =>
    Object.values(tree).flatMap((route) => {
        if (!routeMatchesPath(pathname, route.path)) {
            return [];
        }

        const routeTrail = [...trail, route];

        return [
            {
                route,
                score: normalizePath(route.path).length,
                trail: routeTrail,
            },
            ...(route.children
                ? collectRouteMatches(pathname, route.children, routeTrail)
                : []),
        ];
    });

const selectBestRouteMatch = (matches: RouteMatch[]) =>
    matches.reduce<RouteMatch | null>((best, match) => {
        if (!best) {
            return match;
        }

        if (match.score > best.score) {
            return match;
        }

        if (
            match.score === best.score &&
            match.trail.length > best.trail.length
        ) {
            return match;
        }

        return best;
    }, null);

/**
 * Returns the breadcrumb trail – an ordered array of routes from the root to
 * the deepest route that matches the given pathname. If no route matches, an
 * empty array is returned.
 */
export const getBreadcrumbTrail = (
    pathname: string,
    tree: Record<string, Route> = routes,
): Route[] =>
    selectBestRouteMatch(collectRouteMatches(pathname, tree))?.trail ?? [];
