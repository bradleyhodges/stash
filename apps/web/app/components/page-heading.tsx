import { font } from "@repo/design-system/fonts";
import { cn } from "@repo/design-system/lib/utils";
import type { TablerIcon } from "@tabler/icons-react";

export const PageHeading = ({
    title,
    icon: Icon,
}: {
    title: string;
    icon?: TablerIcon;
}) => {
    return (
        <h1
            className={cn(
                "flex items-center gap-3 text-4xl font-extrabold",
                font.figtree.className,
            )}
        >
            {Icon && <Icon aria-hidden="true" className="size-8 opacity-80" />}
            <span>{title}</span>
        </h1>
    );
};
