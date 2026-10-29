import { cn } from "@repo/design-system/lib/utils";
import type { ComponentProps, ReactNode } from "react";

import styles from "./workspace-motion.module.css";

export function Workspace({
    title,
    icon,
    description,
    actions,
    children,
    refined = false,
    className,
    ...props
}: Omit<ComponentProps<"div">, "title"> & {
    title?: ReactNode;
    icon?: ReactNode;
    description?: ReactNode;
    refined?: boolean;
    actions?: ReactNode;
}) {
    return (
        <div
            className={cn(
                "relative mx-auto w-full max-w-360 min-w-0 space-y-6 px-4 py-6 sm:px-7 lg:py-12 lg:pb-32",
                refined && styles.refined,
                className,
            )}
            {...props}
        >
            {title && (
                <header className="flex flex-wrap items-center justify-between gap-4 lg:mb-10">
                    <div className="max-w-2xl">
                        <h1 className="flex items-center gap-2.5 text-2xl leading-tight font-bold tracking-tight">
                            {icon && (
                                <span className="flex size-6 items-center justify-center">
                                    {icon}
                                </span>
                            )}
                            <span>{title}</span>
                        </h1>

                        {description && (
                            <p className="mt-1 text-base leading-5 text-pretty text-kumo-subtle">
                                {description}
                            </p>
                        )}
                    </div>

                    {actions && (
                        <div className="flex flex-wrap items-center gap-2">
                            {actions}
                        </div>
                    )}
                </header>
            )}

            {children}
        </div>
    );
}
