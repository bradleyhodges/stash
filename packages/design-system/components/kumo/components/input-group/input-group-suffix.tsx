import type { ReactNode, Ref } from "react";

import { cn } from "../../utils/cn";
import { INPUT_GROUP_SIZE, useInputGroupContext } from "./context";

export interface InputGroupSuffixProps {
    /** Additional CSS classes. */
    className?: string;
    /** Suffix content (e.g., ".workers.dev"). */
    children?: ReactNode;
}

/**
 * Inline suffix that flows seamlessly next to the typed input value.
 * Input width adjusts automatically via CSS `field-sizing: content`.
 */
export const Suffix = Object.assign(
    ({
        className,
        children,
        ref,
    }: InputGroupSuffixProps & { ref?: Ref<HTMLDivElement> }) => {
        const context = useInputGroupContext("Suffix");

        const size = context?.size ?? "base";
        const tokens = INPUT_GROUP_SIZE[size];

        return (
            <div
                ref={ref}
                data-slot="input-group-suffix"
                className={cn(
                    "text-kumo-subtle pointer-events-none flex min-w-0 grow items-center select-none",
                    tokens.fontSize,
                    tokens.suffixPad,
                    className,
                )}
            >
                <span className="truncate">{children}</span>
            </div>
        );
    },
    { displayName: "InputGroup.Suffix" },
);
