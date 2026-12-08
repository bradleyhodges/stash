"use client";

import { Checkbox } from "@repo/design-system/components/checkbox";
import { cn } from "@repo/design-system/lib/utils";
import type { JSX } from "react";
import { useBudgetEditor } from "../plan-provider";

/**
 * Shows a mixed state when only some of the represented rows are selected.
 *
 * @param props - The represented row keys and accessible label.
 */
export const BudgetSelectionCheckbox = ({
    keys,
    label,
}: {
    keys: string[];
    label: string;
}): JSX.Element => {
    const editor = useBudgetEditor();
    const selected = keys.filter((key) => editor.selectedKeys.has(key)).length;
    const mixed = selected > 0 && selected < keys.length;

    return (
        <Checkbox
            aria-label={label}
            checked={keys.length > 0 && selected === keys.length}
            indeterminate={mixed}
            disabled={editor.saving || !keys.length}
            onCheckedChange={(checked) => editor.selectItems(keys, checked)}
            className={cn(
                "mx-auto cursor-pointer bg-white",
                mixed &&
                    "border-primary bg-primary before:h-0.5 before:w-2 before:bg-primary-foreground [&_svg]:hidden",
            )}
        />
    );
};
