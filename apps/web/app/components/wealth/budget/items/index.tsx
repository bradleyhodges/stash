"use client";

import { TabsContent } from "@repo/design-system/components/tabs";
import { type ComponentProps, type JSX, lazy, Suspense } from "react";
import { WorkspaceSkeleton } from "../../shared/workspace-skeleton";
import { BudgetPlanContent } from "../plan-provider";
import type { BudgetItemsView } from "./editor";

const LazyBudgetItemsView = lazy(() =>
    import("./editor").then(({ BudgetItemsView }) => ({
        default: BudgetItemsView,
    })),
);

/**
 * Loads the table when its tab and budget data are ready. The workspace
 * provider owns the edit session across tab changes.
 *
 * @param props - The saved category icons rendered by the budget table.
 */
export const BudgetItemsPanel = (
    props: ComponentProps<typeof BudgetItemsView>,
): JSX.Element => (
    <TabsContent value="items">
        <BudgetPlanContent>
            <Suspense fallback={<WorkspaceSkeleton />}>
                <LazyBudgetItemsView {...props} />
            </Suspense>
        </BudgetPlanContent>
    </TabsContent>
);
