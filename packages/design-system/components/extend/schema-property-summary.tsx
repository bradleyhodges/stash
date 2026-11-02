import { cn } from "@repo/design-system/lib/utils";
import type { ReactNode } from "react";

import type { SchemaBuilderProperty } from "./schema-builder-model";

/** The read-only property summary shared by drag cards and nested previews. */
export function SchemaPropertySummary({
    property,
    typeBadge,
    variant,
    hasNestedEditor,
}: {
    property: Pick<SchemaBuilderProperty, "key" | "description">;
    typeBadge: ReactNode;
    variant: "drag" | "preview";
    hasNestedEditor: boolean;
}) {
    return (
        <div
            className={cn(
                "grid items-center",
                variant === "drag"
                    ? "grid-cols-[minmax(0,1fr)_auto_minmax(0,1.35fr)]"
                    : "grid-cols-[minmax(0,1fr)_auto_minmax(0,1.25fr)]",
                hasNestedEditor && "bg-muted/20",
            )}
        >
            <div className="min-w-0 px-3 py-2 font-mono">
                <span className="block truncate">
                    {property.key || "property_key"}
                </span>
            </div>
            <div className="border-l px-2 py-1.5">{typeBadge}</div>
            <div className="min-w-0 border-l px-3 py-2 text-muted-foreground">
                <span className="block truncate">
                    {property.description ||
                        (variant === "drag"
                            ? "Describe what this field should extract."
                            : "Description")}
                </span>
            </div>
        </div>
    );
}
