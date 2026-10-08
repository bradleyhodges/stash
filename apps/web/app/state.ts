import type React from "react";
import { create } from "zustand";

type AppState = {
    animateBrands: boolean;
    setAnimateBrands: (animateBrands: boolean) => void;
    showHeader: boolean;
    setShowHeader: (showHeader: boolean) => void;
    showFooter: boolean;
    setShowFooter: (showFooter: boolean) => void;
    headerContent: {
        title: string | React.ReactNode;
        description: string | React.ReactNode;
    };
    headerContentJustify: "center" | "left";
    setHeaderContentJustify: (
        headerContentJustify: AppState["headerContentJustify"],
    ) => void;
    setHeaderContent: (headerContent: AppState["headerContent"]) => void;
    showHeaderContent: boolean;
    setShowHeaderContent: (showHeaderContent: boolean) => void;
    footerCtaMode: "signin" | "signup" | "hidden";
    setFooterCtaMode: (footerCtaMode: AppState["footerCtaMode"]) => void;
};

export const useAppState = create<AppState>((set) => ({
    animateBrands: true,
    setAnimateBrands: (animateBrands: boolean) => set({ animateBrands }),
    showHeader: true,
    setShowHeader: (showHeader: boolean) => set({ showHeader }),
    showFooter: true,
    setShowFooter: (showFooter: boolean) => set({ showFooter }),
    headerContent: {
        title: "Sign in to Advena",
        description: "to access Advena products and services",
    },
    headerContentJustify: "center",
    setHeaderContentJustify: (
        headerContentJustify: AppState["headerContentJustify"],
    ) => set({ headerContentJustify }),
    setHeaderContent: (headerContent: AppState["headerContent"]) =>
        set({ headerContent }),
    showHeaderContent: true,
    setShowHeaderContent: (showHeaderContent: boolean) =>
        set({ showHeaderContent }),
    footerCtaMode: "signup",
    setFooterCtaMode: (footerCtaMode: AppState["footerCtaMode"]) =>
        set({ footerCtaMode }),
}));
