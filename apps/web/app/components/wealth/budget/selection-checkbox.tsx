"use client";

import { Checkbox } from "@repo/design-system/components/checkbox";
import { cn } from "@repo/design-system/lib/utils";

import { useBudgetEditor } from "./plan-provider";

export function BudgetSelectionCheckbox({
    keys,
    label,
}: {
    keys: string[];
    label: string;
}) {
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
}
