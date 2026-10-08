"use client";

import { Tabs } from "@repo/design-system/components/ui/tabs";
import { createContext, useCallback, useContext, useState } from "react";
import { DEFAULT_TAB, indexOfTab, isTabValue, type TabValue } from "./tabs";

export type TabTransition = {
    value: TabValue;
    /** 1 when the user moved right along the tab strip, -1 when they moved left. */
    direction: 1 | -1;
};

const TabTransitionContext = createContext<TabTransition | null>(null);

export const useTabTransition = (): TabTransition => {
    const transition = useContext(TabTransitionContext);

    if (!transition) {
        throw new Error("useTabTransition must be used within <TabController>");
    }

    return transition;
};

/**
 * Owns the selected tab.
 *
 * Radix will happily track the value itself, but the panel transition needs to
 * know which way the user travelled along the strip, and that can only be known
 * at the moment the value changes. So the value is held here and each change is
 * folded into a direction that the panels animate against.
 */
export const TabController = ({
    children,
    defaultValue = DEFAULT_TAB,
}: {
    children: React.ReactNode;
    defaultValue?: TabValue;
}) => {
    const [transition, setTransition] = useState<TabTransition>({
        value: defaultValue,
        direction: 1,
    });

    const handleValueChange = useCallback((next: string) => {
        setTransition((current) => {
            if (next === current.value || !isTabValue(next)) {
                return current;
            }

            return {
                value: next,
                direction:
                    indexOfTab(next) < indexOfTab(current.value) ? -1 : 1,
            };
        });
    }, []);

    return (
        <TabTransitionContext.Provider value={transition}>
            <Tabs onValueChange={handleValueChange} value={transition.value}>
                {children}
            </Tabs>
        </TabTransitionContext.Provider>
    );
};
