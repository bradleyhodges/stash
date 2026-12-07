"use client";

import { Spinner } from "@repo/design-system/components/spinner";
import { Tabs } from "@repo/design-system/components/tabs";
import { type JSX, lazy, type ReactNode, Suspense, useState } from "react";
import { useUrlTab } from "@/lib/navigation/use-url-tab";
import { ViewTabsPanel } from "../shared/view-tabs";

const PLANNING_TABS = ["tax", "fire", "loan"] as const;

const FireSection = lazy(async () => ({
    default: (await import("./fire")).FireSection,
}));

const LoanSection = lazy(async () => ({
    default: (await import("./loan")).LoanSection,
}));

const PANEL_LOADING = (
    <div
        className="flex min-h-40 items-center justify-center gap-2 text-sm"
        role="status"
    >
        <Spinner aria-hidden="true" size={16} />

        <span>Loading planning tool…</span>
    </div>
);

type PlanningTab = (typeof PLANNING_TABS)[number];

/**
 * Loads each optional calculator on first selection and keeps its local draft
 * mounted while another tab is active.
 *
 * @param props - The server-rendered tab list and default tax tool.
 * @returns URL-controlled planning tools that retain visited calculators.
 */
export const PlanningTabs = ({
    children,
}: {
    children: ReactNode;
}): JSX.Element => {
    const [tab, selectTab] = useUrlTab({
        values: PLANNING_TABS,
        defaultValue: "tax",
    });
    const [visited, setVisited] = useState<ReadonlySet<PlanningTab>>(
        () => new Set(["tax"]),
    );

    // Record the active tab for URL changes from both the UI and browser history
    if (!visited.has(tab)) setVisited(new Set([...visited, tab]));

    return (
        <Tabs value={tab} onValueChange={selectTab} className="min-w-0 gap-5">
            {children}

            <ViewTabsPanel value="fire" keepMounted>
                {visited.has("fire") && (
                    <Suspense fallback={PANEL_LOADING}>
                        <FireSection />
                    </Suspense>
                )}
            </ViewTabsPanel>

            <ViewTabsPanel value="loan" keepMounted>
                {visited.has("loan") && (
                    <Suspense fallback={PANEL_LOADING}>
                        <LoanSection />
                    </Suspense>
                )}
            </ViewTabsPanel>
        </Tabs>
    );
};
