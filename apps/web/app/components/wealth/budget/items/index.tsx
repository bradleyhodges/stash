"use client";

import { TabsContent } from "@repo/design-system/components/tabs";
import { type ComponentProps, type JSX, lazy, Suspense } from "react";
import { Loading } from "../../../loading";
import { BudgetPlanContent } from "../plan-provider";
import { BudgetItemsSample } from "../sample";
import type { BudgetItemsView } from "./editor";

const LazyBudgetItemsView = lazy(() =>
    import("./editor").then(({ BudgetItemsView }) => ({
        default: BudgetItemsView,
    })),
);

const ITEMS_LOADING = (
    <Loading label="Loading budget items…">
        <BudgetItemsSample />
    </Loading>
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
        <BudgetPlanContent fallback={ITEMS_LOADING}>
            <Suspense fallback={ITEMS_LOADING}>
                <LazyBudgetItemsView {...props} />
            </Suspense>
        </BudgetPlanContent>
    </TabsContent>
);
