import { cn } from "@repo/design-system/lib/utils";
import { AnimatePresence, domMax, LazyMotion } from "motion/react";
import * as m from "motion/react-m";
import type { Dispatch, JSX, SetStateAction } from "react";
import { initialBudgetFilters } from "@/lib/wealth/budget-view";
import type { useBudgetEditor } from "../plan-provider";
import { BudgetBulkActions } from "./bulk-actions";
import { BudgetEditActions } from "./editor-actions";
import { BudgetFilters } from "./filters";

/**
 * Shows filters in the read view and bulk actions while editing the budget.
 *
 * @param props - The current draft state, plan, filters and motion preference.
 */
export const BudgetItemsToolbar = ({
    editor,
    filters,
    plan,
    setFilters,
    reduced,
}: {
    editor: ReturnType<typeof useBudgetEditor>;
    filters: typeof initialBudgetFilters;
    plan: NonNullable<ReturnType<typeof useBudgetEditor>["tablePlan"]>;
    setFilters: Dispatch<SetStateAction<typeof initialBudgetFilters>>;
    reduced: boolean | null;
}): JSX.Element => (
    <LazyMotion features={domMax}>
        <m.div
            className={cn(
                "relative flex flex-row flex-nowrap items-center gap-3",
                !editor.editing ? "justify-between" : "justify-end",
            )}
        >
            <AnimatePresence initial={false} mode="popLayout">
                {!editor.editing && (
                    <m.div
                        key="filters"
                        initial={{ opacity: 0, y: -4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -4 }}
                        layout
                        transition={{
                            duration: reduced ? 0 : 0.18,
                        }}
                        className="min-w-0 flex-1 basis-full 2xl:basis-auto"
                    >
                        <BudgetFilters
                            filters={filters}
                            plan={plan}
                            onChange={(field, value) =>
                                setFilters((current) => ({
                                    ...current,
                                    [field]: value,
                                }))
                            }
                            onReset={() => setFilters(initialBudgetFilters)}
                        />
                    </m.div>
                )}
            </AnimatePresence>

            {editor.editing && <BudgetBulkActions />}

            <BudgetEditActions />
        </m.div>
    </LazyMotion>
);
