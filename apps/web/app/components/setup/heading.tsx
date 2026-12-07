import { font } from "@repo/design-system/fonts";
import { cn } from "@repo/design-system/lib/utils";
import type { ReactElement, ReactNode } from "react";

type SetupHeadingProps = {
    children: ReactNode;
    className?: string;
};

export const SetupHeading = ({
    children,
    className,
}: SetupHeadingProps): ReactElement => {
    return (
        <h1
            className={cn(
                "text-2xl font-bold",
                font.figtree.className,
                className,
            )}
        >
            {children}
        </h1>
    );
};

export const SetupSubHeading = ({
    as: Element = "p",
    children,
    className,
}: SetupHeadingProps & { as?: "p" | "div" }): ReactElement => (
    <Element className={cn("text-base font-[350]", className)}>
        {children}
    </Element>
);
