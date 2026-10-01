import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { Separator } from "@repo/design-system/components/ui/separator";
import { cn } from "@repo/design-system/lib/utils";
import type * as React from "react";
import { type GroupVariantProps, groupVariants } from "./group.variants";

function Group({
    className,
    orientation,
    children,
    ...props
}: {
    className?: string;
    orientation?: GroupVariantProps["orientation"];
    children: React.ReactNode;
} & React.ComponentProps<"fieldset">) {
    return (
        <fieldset
            className={cn(
                "min-w-0 border-0 p-0",
                groupVariants({ orientation }),
                className,
            )}
            data-orientation={orientation}
            data-slot="group"
            {...props}
        >
            {children}
        </fieldset>
    );
}

function GroupText({
    className,
    render,
    ...props
}: useRender.ComponentProps<"div">) {
    const defaultProps = {
        className: cn(
            "relative inline-flex items-center whitespace-nowrap rounded-lg border border-border bg-kumo-muted bg-clip-padding px-[calc(--spacing(3)-1px)] text-muted-foreground text-base sm:text-sm shadow-xs outline-none transition-shadow before:pointer-events-none before:absolute before:inset-0 before:rounded-[calc(var(--radius-lg)-1px)] before:shadow-[0_1px_--theme(--color-black/4%)] dark:bg-input/64 dark:before:shadow-[0_-1px_--theme(--color-white/8%)] [&_svg:not([class*='size-'])]:size-4.5 sm:[&_svg:not([class*='size-'])]:size-4 [&_svg]:shrink-0 [&_svg]:-mx-0.5",
            className,
        ),
        "data-slot": "group-text",
    };
    return useRender({
        defaultTagName: "div",
        props: mergeProps(defaultProps, props),
        render,
    });
}

function GroupSeparator({
    className,
    orientation = "vertical",
    ...props
}: {
    className?: string;
} & React.ComponentProps<typeof Separator>) {
    return (
        <Separator
            className={cn(
                "has-[+[data-slot=input-control]:focus-within,+[data-slot=select-trigger]:focus-visible+*,+[data-slot=number-field]:focus-within]:bg-ring [[data-slot=input-control]:focus-within+&,[data-slot=select-trigger]:focus-visible+*+&,[data-slot=number-field]:focus-within+&]:bg-ring pointer-events-none relative z-20 has-[+[data-slot=input-control]:focus-within,+[data-slot=select-trigger]:focus-visible+*,+[data-slot=number-field]:focus-within]:translate-x-px [[data-slot=input-control]:focus-within+&,[data-slot=select-trigger]:focus-visible+*+&]:-translate-x-px",
                className,
            )}
            orientation={orientation}
            {...props}
        />
    );
}

export {
    Group,
    Group as ButtonGroup,
    GroupSeparator,
    GroupSeparator as ButtonGroupSeparator,
    GroupText,
    GroupText as ButtonGroupText,
};
