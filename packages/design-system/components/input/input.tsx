import { Input as InputPrimitive } from "@base-ui/react/input";
import { cn } from "@repo/design-system/lib/utils";
import type * as React from "react";

import { Input as BaseInput } from "../ui/input";
import { VanishingInputPlaceholder } from "../vanishing-input-placeholder";
import { inputClassNames } from "./styles";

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
