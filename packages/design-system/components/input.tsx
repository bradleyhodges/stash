import { font } from "@repo/design-system/fonts";
import { cn } from "@repo/design-system/lib/utils";
import type * as React from "react";

import { Input as BaseInput } from "./ui/input";

export type InputProps = React.ComponentProps<"input"> & {
    appearance?: "default" | "auth" | "compact";
    containerClassName?: string;
    rejectClassNames?: boolean;
    children?: React.ReactNode;
};

function Input({
    className,
    containerClassName,
    type,
    appearance,
    children,
    rejectClassNames = false,
    ...props
}: InputProps) {
    if (appearance || containerClassName || children) {
        const resolvedAppearance = appearance ?? "default";

        return (
            <div
                className={cn(
                    "group relative w-full",
                    resolvedAppearance === "compact" ? "h-10.5" : "h-13",
                    containerClassName,
                )}
                data-slot="input-container"
            >
                <BaseInput
                    type={type}
                    data-slot="input"
                    className={cn(
                        rejectClassNames
                            ? undefined
                            : cn(
                                  "peer relative z-20 flex w-full min-w-0 text-black shadow-xs outline-none transition-[color,border-color,box-shadow,background-color] selection:bg-primary selection:text-primary-foreground file:inline-flex file:border-0 file:bg-transparent file:font-medium file:text-foreground file:text-sm placeholder:text-slate-300/80 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 dark:bg-input/30",
                                  "focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring",
                                  "aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40",
                                  resolvedAppearance === "auth"
                                      ? "h-[inherit] rounded-md border border-input bg-transparent px-3 py-1 text-base file:h-7"
                                      : cn(
                                            "h-[inherit] rounded-xl border border-slate-300 bg-white transition-[border-color,box-shadow,background-color] duration-200 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50",
                                            resolvedAppearance === "compact"
                                                ? "px-3.5 py-1 text-[16px] lg:text-[15px]"
                                                : "p-4 text-[16px] md:text-lg",
                                        ),
                                  font.inter.className,
                              ),
                            "text-base",
                        className,
                    )}
                    {...props}
                />

                {children}

                <div
                    className={cn(
                        "pointer-events-none absolute -inset-px z-10 select-none bg-red-600/80 opacity-0 backdrop-blur-sm transition-[opacity,background-color] peer-[aria-invalid=true]:opacity-100",
                        props["aria-invalid"] && "opacity-100",
                        resolvedAppearance === "auth"
                            ? "rounded-md"
                            : "rounded-[15px]",
                    )}
                    aria-hidden={true}
                    data-slot="input-border"
                />
            </div>
        );
    }

    return <BaseInput type={type} className={className} {...props} />;
}

export { Input };
