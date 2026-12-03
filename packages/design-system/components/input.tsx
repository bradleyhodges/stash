import { Input as InputPrimitive } from "@base-ui/react/input";
import { font } from "@repo/design-system/fonts";
import { cn } from "@repo/design-system/lib/utils";
import type * as React from "react";
import { Input as BaseInput } from "./ui/input";
import { VanishingInputPlaceholder } from "./vanishing-input-placeholder";

export const inputClassNames = cn(
    "peer relative flex w-full min-w-0 text-black shadow-xs transition-[color,border-color,box-shadow,background-color] outline-none selection:bg-primary selection:text-primary-foreground file:inline-flex file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-slate-300/80 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 dark:bg-input/30",
    "disabled:text-kumo-default/70! border border-gray-300/80 not-disabled:hover:bg-gray-50 disabled:bg-gray-200/50!",
    "aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40",
    "h-[36px] rounded-lg px-3.5 py-1 text-[16px] transition-[border-color,box-shadow,background-color] duration-200 placeholder:text-slate-300 md:text-sm",
    font.inter.className,
);

export type InputProps = React.ComponentProps<"input"> & {
    appearance?: "default" | "auth" | "compact";
    containerClassName?: string;
    rejectClassNames?: boolean;
    children?: React.ReactNode;
    placeholders?: string[];
    endChildren?: React.ReactNode;
};

/** Compose the field appearance, animated placeholder and optional end controls. */
export const Input = ({
    placeholders,
    className,
    containerClassName,
    type,
    appearance,
    children,
    rejectClassNames = false,
    endChildren,
    ...props
}: InputProps): React.ReactElement => {
    const classNames = cn(
        rejectClassNames ? undefined : inputClassNames,
        className,
    );

    if (appearance || containerClassName || children || endChildren) {
        const resolvedAppearance = appearance ?? "default";

        return (
            <div
                className={cn(
                    "group relative h-9 w-full has-[input:disabled]:cursor-not-allowed",
                    containerClassName,
                )}
                data-slot="input-container"
            >
                <VanishingInputPlaceholder placeholders={placeholders}>
                    {rejectClassNames ? (
                        <InputPrimitive
                            type={type}
                            data-slot="input"
                            className={cn("h-[inherit]", classNames)}
                            placeholder=" "
                            {...props}
                        />
                    ) : (
                        <BaseInput
                            type={type}
                            data-slot="input"
                            className={cn("h-[inherit]", classNames)}
                            placeholder=" "
                            {...props}
                        />
                    )}
                    {endChildren}
                </VanishingInputPlaceholder>

                {children}

                <div
                    className={cn(
                        "pointer-events-none absolute -inset-px z-10 bg-red-600/80 opacity-0 backdrop-blur-sm transition-[opacity,background-color] select-none peer-[aria-invalid=true]:opacity-100",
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
            {rejectClassNames ? (
                <InputPrimitive
                    type={type}
                    data-slot="input"
                    className={cn("h-[inherit]", classNames)}
                    placeholder=" "
                    {...props}
                />
            ) : (
                <BaseInput
                    type={type}
                    className={classNames}
                    placeholder=" "
                    {...props}
                />
            )}
            {endChildren}
        </VanishingInputPlaceholder>
    );
};
