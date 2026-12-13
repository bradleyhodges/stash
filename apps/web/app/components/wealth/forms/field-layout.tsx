import { Badge } from "@repo/design-system/components/badge";
import { cn } from "@repo/design-system/lib/utils";
import { AnimatePresence, domMax, LazyMotion, m } from "motion/react";
import type { JSX } from "react";
import { Fragment, type ReactNode } from "react";
import { InfoPopover } from "../shared/info-popover";

export interface FieldLayoutProps {
    id: string;
    label: string;
    hint?: string | ReactNode;
    help?: ReactNode;
    showLabel?: boolean;
    optional?: boolean;
    orientation?: "vertical" | "horizontal";
    containerClassName?: string;
    hintClassName?: string;
    children: ReactNode;
    advanced?: boolean;
}

/**
 * Shares accessible labels, hints and errors between stacked and horizontal form rows.
 *
 * @param props - The field content, orientation and associated documentation.
 */
export const FieldLayout = ({
    id,
    label,
    hint,
    help,
    showLabel = true,
    optional = false,
    orientation = "vertical",
    containerClassName,
    hintClassName,
    advanced = false,
    children,
}: FieldLayoutProps): JSX.Element => {
    const horizontal = orientation === "horizontal";
    const Comp = horizontal ? "li" : "div";
    const description = hint && (
        <m.p
            layout="position"
            key="hint"
            id={`${id}-hint`}
            className={cn("text-sm leading-5 text-kumo-subtle", hintClassName)}
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 10 }}
            transition={{ duration: 0.2, ease: "easeInOut" }}
        >
            {hint}
        </m.p>
    );

    return (
        <Comp
            className={cn(
                "relative min-w-0",
                horizontal
                    ? "flex flex-col gap-x-6 gap-y-2 py-4 sm:flex-row sm:items-center"
                    : showLabel && "space-y-1",
                containerClassName,
            )}
            data-orientation={orientation}
            key={`${id}-${label}-component`}
        >
            <LazyMotion features={domMax}>
                <AnimatePresence key={`${id}-${label}-animate`} initial={false}>
                    <m.div
                        initial={{ scale: 0.98, opacity: 0, height: 0 }}
                        animate={{
                            scale: 1,
                            opacity: 1,
                            height: "auto",
                        }}
                        exit={{ scale: 0.98, opacity: 0, height: 0 }}
                        transition={{
                            duration: 0.1,
                            ease: "easeInOut",
                        }}
                        className={cn(
                            "flex gap-1",
                            showLabel ? "min-h-5" : "sr-only",
                            horizontal
                                ? "min-w-0 flex-col items-start gap-0.5 sm:w-64 sm:shrink-0 md:w-86"
                                : "items-center",
                        )}
                        data-slot="field-layout"
                        key={`${id}-${label}-field-layout`}
                    >
                        <div className="flex items-center gap-1" key="label">
                            <label
                                htmlFor={id}
                                className="flex items-center gap-0.5 text-sm font-semibold text-[#32373d] dark:text-foreground"
                                data-slot="field-label"
                            >
                                {label}

                                {optional && (
                                    <Badge
                                        variant="secondary"
                                        className="text-gray-500"
                                    >
                                        Optional
                                    </Badge>
                                )}

                                {advanced && (
                                    <Badge variant="destructive">
                                        Advanced
                                    </Badge>
                                )}
                            </label>

                            {showLabel && help && (
                                <Fragment key="help">
                                    <InfoPopover title={label}>
                                        {help}
                                    </InfoPopover>
                                </Fragment>
                            )}
                        </div>

                        {horizontal && description}
                    </m.div>

                    {horizontal ? (
                        <m.div
                            className="w-full min-w-0 space-y-1 sm:max-w-lg"
                            layout="position"
                            data-slot="field-children"
                            key={`${id}-${label}-field-children`}
                        >
                            {children}
                        </m.div>
                    ) : (
                        <Fragment key={`${id}-${label}-field-children`}>
                            {children}
                        </Fragment>
                    )}

                    {!horizontal && description}
                </AnimatePresence>
            </LazyMotion>
        </Comp>
    );
};
