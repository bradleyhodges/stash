"use client";

import type { RoutedEntry } from "@repo/shared/budget/allocation-types";
import type { JSX } from "react";
import { useState } from "react";
import { useLocation } from "@/lib/navigation/location";
import { BudgetItemDialog } from "./item-dialog";

/** Resolve calendar links after the budget plan has loaded. */
export const BudgetLinkedItem = ({
    entries,
}: {
    entries: RoutedEntry[];
}): JSX.Element | null => {
    const location = useLocation();
    const [dismissed, setDismissed] = useState<string | null>(null);
    const sourceKey = new URL(
        location || "/budget",
        "https://stash.local",
    ).searchParams.get("item");
    const entry = entries.find((item) => item.id === sourceKey);
    if (!entry || dismissed === location) return null;

    return (
        <BudgetItemDialog
            key={location}
            entry={entry}
            initiallyOpen
            onClose={() => setDismissed(location)}
        />
    );
};
