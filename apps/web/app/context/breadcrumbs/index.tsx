"use client";

import { usePathname } from "next/navigation";
import {
    type ReactElement,
    type ReactNode,
    useCallback,
    useMemo,
    useState,
} from "react";
import {
    BreadcrumbContext,
    type BreadcrumbContextValue,
    type BreadcrumbItem,
    type BreadcrumbOptions,
    type BreadcrumbState,
} from "./context";

export {
    type BreadcrumbItem,
    type BreadcrumbMode,
    useBreadcrumbs,
} from "./context";
export {
    BreadcrumbController,
    BreadcrumbLoadingController,
} from "./controller";

/**
 * Stores breadcrumb changes for the current pathname and discards stale route state.
 *
 * @param props - The children that publish or consume route breadcrumbs.
 *
 * @returns The breadcrumb provider around the current route tree.
 */
export const BreadcrumbProvider = ({
    children,
}: {
    children: ReactNode;
}): ReactElement => {
    const pathname = usePathname();
    const [state, setState] = useState<BreadcrumbState | null>(null);

    /**
     * Publishes a snapshot while retaining display options already set for this route.
     *
     * @param items - The breadcrumb items to publish.
     * @param options - Optional mode and loading overrides.
     */
    const setBreadcrumbs = useCallback(
        (items: BreadcrumbItem[], options?: BreadcrumbOptions): void => {
            setState((current) => {
                const currentForPath =
                    current?.pathname === pathname ? current : null;

                return {
                    pathname,
                    mode: options?.mode ?? currentForPath?.mode ?? "append",
                    items: copyBreadcrumbItems(items),
                    currentLoading:
                        options?.currentLoading ??
                        currentForPath?.currentLoading ??
                        false,
                };
            });
        },
        [pathname],
    );

    const appendBreadcrumbs = useCallback(
        (
            items: BreadcrumbItem[],
            options?: Omit<BreadcrumbOptions, "mode">,
        ): void => setBreadcrumbs(items, { ...options, mode: "append" }),
        [setBreadcrumbs],
    );

    const replaceBreadcrumbs = useCallback(
        (
            items: BreadcrumbItem[],
            options?: Omit<BreadcrumbOptions, "mode">,
        ): void => setBreadcrumbs(items, { ...options, mode: "replace" }),
        [setBreadcrumbs],
    );

    /** Clears this route's breadcrumbs without affecting a route that has since mounted. */
    const resetBreadcrumbs = useCallback((): void => {
        setState((current) =>
            current?.pathname === pathname ? null : current,
        );
    }, [pathname]);

    /**
     * Toggles the current breadcrumb skeleton while preserving committed items.
     *
     * @param loading - Whether the route is still resolving its breadcrumb label.
     */
    const setCurrentBreadcrumbLoading = useCallback(
        (loading: boolean): void => {
            setState((current) => {
                const currentForPath =
                    current?.pathname === pathname ? current : null;

                // Avoid publishing empty state when a route clears loading before publishing items
                if (!currentForPath && !loading) return null;

                return {
                    pathname,
                    mode: currentForPath?.mode ?? "append",
                    items: currentForPath
                        ? copyBreadcrumbItems(currentForPath.items)
                        : [],
                    currentLoading: loading,
                };
            });
        },
        [pathname],
    );

    const value = useMemo<BreadcrumbContextValue>(
        () => ({
            state: state?.pathname === pathname ? state : null,
            setBreadcrumbs,
            appendBreadcrumbs,
            replaceBreadcrumbs,
            resetBreadcrumbs,
            setCurrentBreadcrumbLoading,
        }),
        [
            pathname,
            state,
            setBreadcrumbs,
            appendBreadcrumbs,
            replaceBreadcrumbs,
            resetBreadcrumbs,
            setCurrentBreadcrumbLoading,
        ],
    );

    return (
        <BreadcrumbContext.Provider value={value}>
            {children}
        </BreadcrumbContext.Provider>
    );
};

const copyBreadcrumbItems = (items: BreadcrumbItem[]): BreadcrumbItem[] =>
    items.map((item) => ({ ...item }));
