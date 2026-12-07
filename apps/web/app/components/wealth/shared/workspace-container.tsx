import { cn } from "@repo/design-system/lib/utils";
import type { ComponentProps, JSX } from "react";
import styles from "./workspace-motion.module.css";

/** Share page spacing with interactive content without importing the server page header. */
export const WorkspaceContainer = ({
    refined = false,
    className,
    ...props
}: ComponentProps<"div"> & { refined?: boolean }): JSX.Element => (
    <div
        className={cn(
            "relative mx-auto w-full max-w-360 min-w-0 space-y-6 px-4 py-6 sm:px-7 lg:py-12 lg:pb-32",
            refined && styles.refined,
            className,
        )}
        {...props}
    />
);
