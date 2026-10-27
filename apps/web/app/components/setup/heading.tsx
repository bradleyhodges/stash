import { font } from "@repo/design-system/fonts";
import { cn } from "@repo/design-system/lib/utils";

export const SetupHeading = ({
    children,
    className,
}: {
    children: React.ReactNode;
    className?: string;
}) => {
    return (
        <h1
            className={cn(
                "font-bold text-2xl",
                font.figtree.className,
                className,
            )}
        >
            {children}
        </h1>
    );
};

export const SetupSubHeading = ({
    children,
    className,
}: {
    children: React.ReactNode;
    className?: string;
}) => {
    return <p className={cn("font-[350] text-base", className)}>{children}</p>;
};
