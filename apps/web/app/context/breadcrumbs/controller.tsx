"use client";

import { useEffect } from "react";

import {
    type BreadcrumbItem,
    type BreadcrumbMode,
    useBreadcrumbs,
} from "./provider";

interface BreadcrumbControllerProps {
    items: BreadcrumbItem[];
    mode?: BreadcrumbMode;
    currentLoading?: boolean;
}

export const BreadcrumbController = ({
    items,
    mode = "append",
    currentLoading,
}: BreadcrumbControllerProps) => {
    const { resetBreadcrumbs, setBreadcrumbs } = useBreadcrumbs();

    useEffect(() => {
        setBreadcrumbs(items, { currentLoading, mode });

        return () => {
            resetBreadcrumbs();
        };
    }, [currentLoading, items, mode, resetBreadcrumbs, setBreadcrumbs]);

    return null;
};

export const BreadcrumbLoadingController = ({
    loading,
}: {
    loading: boolean;
}) => {
    const { setCurrentBreadcrumbLoading } = useBreadcrumbs();

    useEffect(() => {
        setCurrentBreadcrumbLoading(loading);

        return () => {
            setCurrentBreadcrumbLoading(false);
        };
    }, [loading, setCurrentBreadcrumbLoading]);

    return null;
};
