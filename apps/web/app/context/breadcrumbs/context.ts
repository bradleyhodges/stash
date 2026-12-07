import { createContext, use } from "react";

export interface BreadcrumbItem {
    label: string;
    href?: string;
    loading?: boolean;
}

export type BreadcrumbMode = "append" | "replace";

export interface BreadcrumbOptions {
    mode?: BreadcrumbMode;
    currentLoading?: boolean;
}

export interface BreadcrumbState {
    pathname: string;
    mode: BreadcrumbMode;
    items: BreadcrumbItem[];
    currentLoading: boolean;
}

export interface BreadcrumbContextValue {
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

export const BreadcrumbContext = createContext<BreadcrumbContextValue | null>(
    null,
);

export const useBreadcrumbs = (): BreadcrumbContextValue => {
    const context = use(BreadcrumbContext);

    if (!context)
        throw new Error(
            "useBreadcrumbs must be used within BreadcrumbProvider",
        );

    return context;
};
