import {
    FieldGroup,
    FieldLegend,
    FieldSet,
} from "@repo/design-system/components/field";
import type { ReactNode } from "react";

export function FormGrid({ children }: { children: ReactNode }) {
    return <div className="grid gap-4 sm:grid-cols-2">{children}</div>;
}

/** Semantic groups keep a long form scannable without adding another save step. */
export function FormSection({
    title,
    description,
    children,
}: {
    title: string;
    description?: string;
    children: ReactNode;
}) {
    return (
        <FieldSet className="min-w-0 gap-4 border-0 p-0">
            <FieldLegend
                className="mb-3 font-semibold text-[16px]"
                variant="label"
            >
                {title}
            </FieldLegend>
            {description && (
                <p className="text-kumo-subtle text-sm leading-5">
                    {description}
                </p>
            )}
            <FieldGroup className="gap-4">{children}</FieldGroup>
        </FieldSet>
    );
}
