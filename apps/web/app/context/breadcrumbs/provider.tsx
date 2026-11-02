"use client";

import { usePathname } from "next/navigation";
import {
    createContext,
    type ReactNode,
    use,
    useCallback,
    useMemo,
    useState,
} from "react";

export interface BreadcrumbItem {
    label: string;
    href?: string;
    loading?: boolean;
}

export type BreadcrumbMode = "append" | "replace";

interface BreadcrumbOptions {
    mode?: BreadcrumbMode;
    currentLoading?: boolean;
}

interface BreadcrumbState {
    pathname: string;
    mode: BreadcrumbMode;
    items: BreadcrumbItem[];
    currentLoading: boolean;
}

interface BreadcrumbContextValue {
    state: BreadcrumbState | null;
    setBreadcrumbs: (
        items: BreadcrumbItem[],
        options?: BreadcrumbOptions,
    ) => void;
    appendBreadcrumbs: (
        items: BreadcrumbItem[],
        options?: Omit<BreadcrumbOptions, "mode">,
    ) => void;
    replaceBreadcrumbs: (
        items: BreadcrumbItem[],
        options?: Omit<BreadcrumbOptions, "mode">,
    ) => void;
    resetBreadcrumbs: () => void;
    setCurrentBreadcrumbLoading: (loading: boolean) => void;
}

const BreadcrumbContext = createContext<BreadcrumbContextValue | null>(null);

const copyBreadcrumbItems = (items: BreadcrumbItem[]) =>
    items.map((item) => ({ ...item }));

export const BreadcrumbProvider = ({ children }: { children: ReactNode }) => {
    const pathname = usePathname();
    const [state, setState] = useState<BreadcrumbState | null>(null);

    const setBreadcrumbs = useCallback(
        (items: BreadcrumbItem[], options?: BreadcrumbOptions) => {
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
        ) => {
            setBreadcrumbs(items, { ...options, mode: "append" });
        },
        [setBreadcrumbs],
    );

    const replaceBreadcrumbs = useCallback(
        (
            items: BreadcrumbItem[],
            options?: Omit<BreadcrumbOptions, "mode">,
        ) => {
            setBreadcrumbs(items, { ...options, mode: "replace" });
        },
        [setBreadcrumbs],
    );

    const resetBreadcrumbs = useCallback(() => {
        setState((current) =>
            current?.pathname === pathname ? null : current,
        );
    }, [pathname]);

    const setCurrentBreadcrumbLoading = useCallback(
        (loading: boolean) => {
            setState((current) => {
                const currentForPath =
                    current?.pathname === pathname ? current : null;

                if (!currentForPath && !loading) {
                    return null;
                }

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

export const useBreadcrumbs = () => {
    const context = use(BreadcrumbContext);

    if (!context) {
        throw new Error(
            "useBreadcrumbs must be used within BreadcrumbProvider",
        );
    }

    return context;
};
