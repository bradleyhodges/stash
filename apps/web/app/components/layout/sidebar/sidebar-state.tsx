"use client";

import { useSidebar } from "@repo/design-system/components/kumo/components/sidebar";
import { useEffect } from "react";

export const SidebarState = () => {
    const sidebar = useSidebar();

    useEffect(() => {
        document.documentElement.style.setProperty(
            "--sidebar-nav-width",
            `${sidebar.open ? sidebar.width : 57}px`,
        );
    }, [sidebar.open, sidebar.width]);

    return null;
};
