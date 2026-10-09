import {
    IconCreditCardHand,
    IconPasswordUser,
    IconUsersGroup,
} from "@tabler/icons-react";
import { CogIcon, MailsIcon, ToolCaseIcon, UsersIcon } from "lucide-react";

export const routes: Record<string, Route> = {
    settings: {
        path: "/preferences",
        name: "Preferences",
        breadcrumb: "My Preferences",
        icon: CogIcon,
        children: {
            // account: {
            //     path: "/settings/account",
            //     name: "Account",
            //     breadcrumb: "Account",
            // },
            // billing: {
            //     path: "/settings/billing",
            //     name: "Billing",
            //     breadcrumb: "Billing",
            // },
        },
    },
    dashboard: {
        path: "/dashboard",
        name: "Home",
        breadcrumb: "Home",
    },
    transactions: {
        path: "/transactions",
        name: "Transactions",
        breadcrumb: "Transactions",
        icon: IconCreditCardHand,
        children: {
            viewTransaction: {
                path: "/transaction/:id",
                name: "View Transaction",
                breadcrumb: "View Transaction",
            },
        },
    },
    // teams: {
    //     path: "/teams",
    //     name: "Teams",
    //     breadcrumb: "Teams",
    //     icon: IconUsersGroup,
    //     children: {
    //         manageTeam: {
    //             path: "/teams/:id",
    //             name: "Manage Team",
    //             breadcrumb: "Manage Team",
    //         },
    //     },
    // },
    // iam: {
    //     path: "/iam",
    //     name: "Identity & Access Management",
    //     breadcrumb: "Identity & Access Management",
    //     icon: UsersIcon,
    //     children: {
    //         index: {
    //             path: "/iam/overview",
    //             name: "Overview",
    //             breadcrumb: "Overview",
    //         },
    //         provisioning: {
    //             path: "/iam/provisioning",
    //             name: "Workforce User Provisioning",
    //             breadcrumb: "Workforce User Provisioning",
    //         },
    //         termination: {
    //             path: "/iam/termination",
    //             name: "Workforce User Termination",
    //             breadcrumb: "Workforce User Termination",
    //         },
    //     },
    // },
    // distributionGroups: {
    //     path: "/distribution-groups",
    //     name: "Distribution Groups",
    //     breadcrumb: "Mail-Enabled Universal Distribution Groups",
    //     icon: MailsIcon,
    //     children: {
    //         index: {
    //             path: "/distribution-groups",
    //             name: "All Groups",
    //             breadcrumb: "All Groups",
    //         },
    //         createGroup: {
    //             path: "/distribution-groups/create-group",
    //             name: "Create Group",
    //             breadcrumb: "Create Group",
    //         },
    //     },
    // },
    // toolbox: {
    //     path: "/toolbox",
    //     name: "Toolbox",
    //     breadcrumb: "Toolbox",
    //     icon: ToolCaseIcon,
    //     children: {
    //         registration: {
    //             path: "/toolbox/registration",
    //             name: "Bob UPN Reservation Tool",
    //             breadcrumb: "Bob UPN Reservation Tool",
    //         },
    //     },
    // },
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
