"use client";

import { Breadcrumbs } from "@repo/design-system/components/breadcrumbs";
import { IconHome } from "@tabler/icons-react";
import { usePathname } from "next/navigation";
import type { JSX } from "react";
import { Fragment } from "react";
import { SkeletonBox } from "skullet/react";
import { getBreadcrumbTrail } from "@/app/conf/routes";
import { type BreadcrumbItem, useBreadcrumbs } from "@/app/context/breadcrumbs";

/** Render the committed App Router path and breadcrumb data still loading on that path. */
export const HeaderBreadcrumbs = ({
    className,
}: {
    className?: string;
}): JSX.Element => {
    const pathname = usePathname();
    const { state } = useBreadcrumbs();

    // Build the breadcrumb trail
    const breadcrumbs = getBreadcrumbTrail(pathname);
    const majorRoute = breadcrumbs.find((route) => route.path !== "/dashboard");
    const MajorRouteIcon = majorRoute?.icon;

    // Skip the root /dashboard crumb because we render it as a Home icon
    const automaticCrumbs = breadcrumbs.reduce<BreadcrumbItem[]>(
        (items, route) => {
            if (route.path !== "/dashboard")
                items.push({
                    href: route.path,
                    label: route.breadcrumb,
                });

            return items;
        },
        [],
    );

    const crumbsToRender =
        state?.mode === "replace"
            ? state.items
            : [...automaticCrumbs, ...(state?.items ?? [])];

    // Check if the current route is /dashboard
    const isDashboard =
        pathname === "/dashboard" && crumbsToRender.length === 0;

    return (
        <Breadcrumbs className={className}>
            {isDashboard ? (
                <Breadcrumbs.Link
                    href="/dashboard"
                    icon={
                        <IconHome
                            aria-hidden="true"
                            data-haptic="selection"
                            size={16}
                        />
                    }
                >
                    <span data-haptic="selection">Dashboard</span>
                </Breadcrumbs.Link>
            ) : (
                <>
                    {/* <Breadcrumbs.Link
                        href="/dashboard"
                        icon={<IconHome aria-hidden="true" size={16} />}
                    >
                        <span className="sr-only">Dashboard</span>
                    </Breadcrumbs.Link> */}

                    {crumbsToRender.map((route, index) => {
                        const isLast = index === crumbsToRender.length - 1;
                        const isFirst = index === 0;
                        const isLoading =
                            Boolean(state?.currentLoading) ||
                            Boolean(route.loading);

                        return (
                            <Fragment
                                key={`${route.href ?? "current"}-${route.label}`}
                            >
                                {isLast || !route.href ? (
                                    <Breadcrumbs.Current>
                                        {isLast && isLoading ? (
                                            <span
                                                className="block w-31 max-w-full"
                                                role="status"
                                            >
                                                <span className="sr-only">
                                                    Loading page name…
                                                </span>

                                                <SkeletonBox
                                                    width="100%"
                                                    height="0.8em"
                                                />
                                            </span>
                                        ) : (
                                            <span className="font-medium">
                                                {route.label}
                                            </span>
                                        )}
                                    </Breadcrumbs.Current>
                                ) : (
                                    <Breadcrumbs.Link
                                        href={route.href}
                                        icon={
                                            isFirst && MajorRouteIcon ? (
                                                <MajorRouteIcon
                                                    data-haptic="selection"
                                                    size={16}
                                                    className="mr-0.5"
                                                />
                                            ) : undefined
                                        }
                                    >
                                        <span
                                            className="font-medium"
                                            data-haptic="selection"
                                        >
                                            {route.label}
                                        </span>
                                    </Breadcrumbs.Link>
                                )}

                                {!isLast && <Breadcrumbs.Separator />}
                            </Fragment>
                        );
                    })}
                </>
            )}
        </Breadcrumbs>
    );
};
