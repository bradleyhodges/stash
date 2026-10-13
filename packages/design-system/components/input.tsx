import { font } from "@repo/design-system/fonts";
import { cn } from "@repo/design-system/lib/utils";
import type * as React from "react";
import { Input as BaseInput } from "./ui/input";
import { VanishingInputPlaceholder } from "./vanishing-input-placeholder";

export type InputProps = React.ComponentProps<"input"> & {
    appearance?: "default" | "auth" | "compact";
    containerClassName?: string;
    rejectClassNames?: boolean;
    children?: React.ReactNode;
    placeholders?: string[];
};

function Input({
    placeholders,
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
                className={cn("group relative h-9 w-full", containerClassName)}
                data-slot="input-container"
            >
                <VanishingInputPlaceholder placeholders={placeholders}>
                    <BaseInput
                        type={type}
                        data-slot="input"
                        className={cn(
                            rejectClassNames
                                ? undefined
                                : cn(
                                      "peer relative z-20 flex w-full min-w-0 text-black shadow-xs outline-none transition-[color,border-color,box-shadow,background-color] selection:bg-primary selection:text-primary-foreground file:inline-flex file:border-0 file:bg-transparent file:font-medium file:text-foreground file:text-sm placeholder:text-slate-300/80 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 dark:bg-input/30",
                                      "disabled:!text-kumo-default/70 border-0 bg-kumo-base ring ring-kumo-hairline not-disabled:hover:bg-kumo-tint disabled:bg-kumo-base/50",
                                      "aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40",
                                      "h-[inherit] rounded-xl px-3.5 py-1 transition-[border-color,box-shadow,background-color] duration-200",
                                      font.inter.className,
                                  ),
                            "text-[16px] placeholder:text-sm md:text-sm",
                            className,
                        )}
                        placeholder=" "
                        {...props}
                    />
                </VanishingInputPlaceholder>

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

    return (
        <VanishingInputPlaceholder placeholders={placeholders}>
            <BaseInput
                type={type}
                className={className}
                placeholder=" "
                {...props}
            />
        </VanishingInputPlaceholder>
    );
}

export { Input };
