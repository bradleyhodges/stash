"use client";

import { useEffect } from "react";
import {
    type BreadcrumbItem,
    type BreadcrumbMode,
    useBreadcrumbs,
} from "./context";

interface BreadcrumbControllerProps {
    items: BreadcrumbItem[];
    mode?: BreadcrumbMode;
    currentLoading?: boolean;
}

/**
 * Publishes the route's breadcrumbs for as long as the controller is mounted.
 *
 * @param props - The route's breadcrumb items, display mode and loading state.
 */
export const BreadcrumbController = ({
    items,
    mode = "append",
    currentLoading,
}: BreadcrumbControllerProps): null => {
    const { resetBreadcrumbs, setBreadcrumbs } = useBreadcrumbs();

    useEffect(() => {
        setBreadcrumbs(items, { currentLoading, mode });

        // Clear this route's contribution when its page leaves the tree
        return resetBreadcrumbs;
    }, [currentLoading, items, mode, resetBreadcrumbs, setBreadcrumbs]);

    return null;
};

/**
 * Keeps the current breadcrumb's loading indicator in sync with its boundary.
 *
 * @param props - Whether the boundary is still resolving.
 */
export const BreadcrumbLoadingController = ({
    loading,
}: {
    loading: boolean;
}): null => {
    const { setCurrentBreadcrumbLoading } = useBreadcrumbs();

    useEffect(() => {
        setCurrentBreadcrumbLoading(loading);

        return () => {
            setCurrentBreadcrumbLoading(false);
        };
    }, [loading, setCurrentBreadcrumbLoading]);

    return null;
};
