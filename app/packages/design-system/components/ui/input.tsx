import { font } from "@repo/design-system/fonts";
import { cn } from "@repo/design-system/lib/utils";
import * as React from "react";

type InputProps = React.ComponentProps<"input"> & {
    appearance?: "default" | "auth" | "compact";
    containerClassName?: string;
    children?: React.ReactNode;
};

function Input({
    className,
    containerClassName,
    type,
    appearance,
    children,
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
                <input
                    type={type}
                    data-slot="input"
                    className={cn(
                        "peer selection:bg-primary selection:text-primary-foreground file:text-foreground dark:bg-input/30 relative z-20 flex w-full min-w-0 text-black shadow-xs transition-[color,border-color,box-shadow,background-color] outline-none file:inline-flex file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-slate-400/80 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50",
                        "focus-visible:border-ring focus-visible:ring-ring focus-visible:ring-[3px]",
                        "aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40",
                        resolvedAppearance === "auth"
                            ? "border-input h-[inherit] rounded-md border bg-transparent px-3 py-1 text-base file:h-7"
                            : cn(
                                  "focus-visible:border-ring focus-visible:ring-ring/50 h-[inherit] rounded-xl border border-slate-300 bg-white transition-[border-color,box-shadow,background-color] duration-200 focus-visible:ring-[3px]",
                                  resolvedAppearance === "compact"
                                      ? "px-3.5 py-1 text-[16px] lg:text-[15px]"
                                      : "p-4 text-[16px] md:text-lg",
                              ),
                        font.inter.className,
                        className,
                    )}
                    {...props}
                />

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
        <input
            type={type}
            data-slot="input"
            className={cn(
                "border-input selection:bg-primary selection:text-primary-foreground file:text-foreground placeholder:text-muted-foreground dark:bg-input/30 h-9 w-full min-w-0 rounded-md border bg-transparent px-3 py-1 text-base shadow-xs transition-[color,box-shadow] outline-none file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-sm file:font-medium disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 md:text-sm",
                "focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]",
                "aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40",
                className,
            )}
            {...props}
        />
    );
}

export { Input };
