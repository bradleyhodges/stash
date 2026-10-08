import { font } from "@repo/design-system/fonts";
import { cn } from "@repo/design-system/lib/utils";
import type { LucideIcon } from "lucide-react";

export const PageHeading = ({
    title,
    icon: Icon,
}: {
    title: string;
    icon?: LucideIcon;
}) => {
    return (
        <h1
            className={cn(
                "flex items-center gap-3 font-extrabold text-4xl",
                font.figtree.className,
            )}
        >
            {Icon && <Icon className="size-8 opacity-80" />}
            <span>{title}</span>
        </h1>
    );
};
