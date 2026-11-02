"use client";

import { Breadcrumbs } from "@repo/design-system/components/kumo/components/breadcrumbs";
import { House } from "lucide-react";
import { usePathname } from "next/navigation";
import Router from "next/router";
import { Fragment, useSyncExternalStore } from "react";

import { getBreadcrumbTrail } from "@/app/conf/routes";
import {
    type BreadcrumbItem,
    useBreadcrumbs,
} from "@/app/context/breadcrumbs/provider";

const routeLoadingListeners = new Set<() => void>();
let routeLoadingSnapshot = false;
let routeLoadingEventsAttached = false;

const notifyRouteLoadingListeners = () => {
    for (const listener of routeLoadingListeners) {
        listener();
    }
};

const setRouteLoadingSnapshot = (loading: boolean) => {
    if (routeLoadingSnapshot === loading) {
        return;
    }

    routeLoadingSnapshot = loading;
    notifyRouteLoadingListeners();
};

const handleRouteChangeStart = () => {
    setRouteLoadingSnapshot(true);
};

const handleRouteChangeEnd = () => {
    setRouteLoadingSnapshot(false);
};

const attachRouteLoadingEvents = () => {
    if (routeLoadingEventsAttached) {
        return;
    }

    Router.events.on("routeChangeStart", handleRouteChangeStart);
    Router.events.on("routeChangeComplete", handleRouteChangeEnd);
    Router.events.on("routeChangeError", handleRouteChangeEnd);
    routeLoadingEventsAttached = true;
};

const detachRouteLoadingEvents = () => {
    if (!routeLoadingEventsAttached) {
        return;
    }

    Router.events.off("routeChangeStart", handleRouteChangeStart);
    Router.events.off("routeChangeComplete", handleRouteChangeEnd);
    Router.events.off("routeChangeError", handleRouteChangeEnd);
    routeLoadingEventsAttached = false;
};

const subscribeRouteLoading = (listener: () => void) => {
    routeLoadingListeners.add(listener);
    attachRouteLoadingEvents();

    return () => {
        routeLoadingListeners.delete(listener);

        if (routeLoadingListeners.size === 0) {
            detachRouteLoadingEvents();
        }
    };
};

const getRouteLoadingSnapshot = () => routeLoadingSnapshot;
const getServerRouteLoadingSnapshot = () => false;

export const HeaderBreadcrumbs = ({ className }: { className?: string }) => {
    const pathname = usePathname();
    const { state } = useBreadcrumbs();
    const loadingPage = useSyncExternalStore(
        subscribeRouteLoading,
        getRouteLoadingSnapshot,
        getServerRouteLoadingSnapshot,
    );

    // Build the breadcrumb trail
    const breadcrumbs = getBreadcrumbTrail(pathname);
    const majorRoute = breadcrumbs.find((route) => route.path !== "/dashboard");
    const MajorRouteIcon = majorRoute?.icon;

    // Skip the root /dashboard crumb because we render it as a Home icon
    const automaticCrumbs = breadcrumbs.reduce<BreadcrumbItem[]>(
        (items, route) => {
            if (route.path !== "/dashboard") {
                items.push({
                    href: route.path,
                    label: route.breadcrumb,
                });
            }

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
                    icon={<House data-haptic="selection" size={16} />}
                >
                    <span data-haptic="selection">Dashboard</span>
                </Breadcrumbs.Link>
            ) : (
                <>
                    {/* <Breadcrumbs.Link
                        href="/dashboard"
                        icon={<House size={16} />}
                    >
                        <span className="sr-only">Dashboard</span>
                    </Breadcrumbs.Link> */}

                    {crumbsToRender.map((route, index) => {
                        const isLast = index === crumbsToRender.length - 1;
                        const isFirst = index === 0;
                        const isLoading =
                            loadingPage ||
                            Boolean(state?.currentLoading) ||
                            Boolean(route.loading);

                        return (
                            <Fragment
                                key={`${route.href ?? "current"}-${route.label}`}
                            >
                                {isLast || !route.href ? (
                                    <Breadcrumbs.Current
                                        {...(isLast &&
                                            isLoading && { loading: true })}
                                    >
                                        <span className="font-medium">
                                            {route.label}
                                        </span>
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
