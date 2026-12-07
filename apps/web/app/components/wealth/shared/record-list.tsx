import { cn } from "@repo/design-system/lib/utils";
import type { ComponentProps, CSSProperties, JSX, ReactNode } from "react";

/** Compact desktop columns become labelled details beneath each record on mobile. */
export const RecordList = ({
    columns,
    headings,
    children,
    label,
    actions = true,
}: {
    columns: string;
    headings: string[];
    children: ReactNode;
    label: string;
    actions?: boolean;
}): JSX.Element => (
    <div
        className="min-w-0 rounded-lg border border-kumo-line bg-kumo-tint/50"
        style={{ "--record-columns": columns } as CSSProperties}
    >
        <div
            aria-hidden="true"
            className="hidden grid-cols-(--record-columns) items-center gap-6 px-4 py-3 text-sm font-medium text-kumo-subtle xl:grid"
        >
            {headings.map((heading) => (
                <span key={heading}>{heading}</span>
            ))}

            {actions && <span className="sr-only">Actions</span>}
        </div>

        <ul
            aria-label={label}
            className="divide-y divide-kumo-line/60 rounded-lg bg-kumo-base xl:border-t xl:border-kumo-line"
        >
            {children}
        </ul>
    </div>
);

export const RecordListItem = ({
    className,
    ...props
}: ComponentProps<"li">): JSX.Element => (
    <li
        className={cn(
            "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-4 px-4 py-4 xl:grid-cols-(--record-columns) xl:gap-6 xl:py-3",
            className,
        )}
        {...props}
    />
);

export const RecordListDetails = ({
    children,
}: {
    children: ReactNode;
}): JSX.Element => (
    <dl className="col-span-2 grid grid-cols-2 gap-x-4 gap-y-3 xl:contents">
        {children}
    </dl>
);

export const RecordListValue = ({
    label,
    children,
    className,
}: {
    label: string;
    children: ReactNode;
    className?: string;
}): JSX.Element => (
    <div className="min-w-0">
        <dt className="mb-1 text-xs text-kumo-subtle xl:sr-only">{label}</dt>

        <dd className={cn("text-sm wrap-break-word tabular-nums", className)}>
            {children}
        </dd>
    </div>
);

export const RecordListActions = ({
    children,
}: {
    children: ReactNode;
}): JSX.Element => (
    <div className="col-start-2 row-start-1 flex justify-end xl:order-last xl:col-auto xl:row-auto">
        {children}
    </div>
);
