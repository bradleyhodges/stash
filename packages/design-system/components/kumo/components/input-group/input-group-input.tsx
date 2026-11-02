import type { Ref } from "react";

import { cn } from "../../utils/cn";
import { Input as InputExternal, type InputProps } from "../input/input";
import { INPUT_GROUP_SIZE, useInputGroupContext } from "./context";

/** Props for InputGroup.Input — omits Field props since InputGroup handles them. */
export type InputGroupInputProps = Omit<
    InputProps,
    "label" | "labelTooltip" | "description" | "error" | "size" | "disabled"
>;

type InputGroupInputRuntimeProps = Partial<
    Pick<InputProps, "description" | "disabled" | "label" | "size">
>;

/**
 * Text input that inherits size, disabled, and error state from InputGroup context.
 * Automatically sets `aria-invalid` when parent has an error.
 */
export const Input = Object.assign(
    ({
        ref,
        ...props
    }: InputGroupInputProps & { ref?: Ref<HTMLInputElement> }) => {
        const context = useInputGroupContext("Input");
        const runtimeProps = props as InputGroupInputRuntimeProps;

        // Warn when props that belong on <InputGroup> are passed directly
        if (process.env.NODE_ENV !== "production" && context) {
            if (runtimeProps.size !== undefined) {
                console.warn(
                    "InputGroup.Input: Set `size` on <InputGroup> instead of <InputGroup.Input>.",
                );
            }
            if (runtimeProps.disabled !== undefined) {
                console.warn(
                    "InputGroup.Input: Set `disabled` on <InputGroup> instead of <InputGroup.Input>.",
                );
            }
            if (runtimeProps.label !== undefined) {
                console.warn(
                    "InputGroup.Input: Use the `label` prop on <InputGroup> instead of <InputGroup.Input>.",
                );
            }
            if (runtimeProps.description !== undefined) {
                console.warn(
                    "InputGroup.Input: Use <InputGroup.Suffix> instead of passing `description` to <InputGroup.Input>.",
                );
            }
        }

        const size = context?.size ?? "base";
        const tokens = INPUT_GROUP_SIZE[size];
        const isIndividual = context?.focusMode === "individual";

        // Auto-set aria-invalid when error is present in context
        const hasError = Boolean(context?.error);

        // Use explicit id if provided, otherwise fall back to context id
        // (links the input to the invisible label overlay for click-to-focus).
        const inputId = props.id ?? context?.inputId;

        return (
            <InputExternal
                ref={ref}
                size={context?.size}
                disabled={context?.disabled || runtimeProps.disabled}
                aria-invalid={hasError || props["aria-invalid"]}
                {...props}
                id={inputId}
                className={cn(
                    // Base input layout: fill height, allow shrinking, strip native border/radius
                    "flex h-full min-w-0 grow items-center rounded-none border-0 bg-transparent font-sans",
                    // Always use full outer padding — the container's has-[] rules reduce
                    // pl/pr to inputSeam on sides that touch an addon.
                    tokens.inputOuter,
                    // Truncate overflowing text with "…" instead of expanding the input
                    "text-ellipsis",
                    // Individual mode: each element owns its own border instead of sharing a container ring
                    isIndividual
                        ? [
                              // Own border replaces the container's shared ring
                              "border-kumo-line relative border ring-0",
                              // Inherit border-radius only on outer edges; inner edges are flat
                              "first:rounded-l-[inherit] last:rounded-r-[inherit]",
                              // Collapse double borders between adjacent elements
                              "not-first:border-l-0",
                              // Hovered element renders above idle siblings to show full border
                              "hover:border-kumo-line hover:z-1",
                              // Focused element renders above hovered siblings for focus indicator
                              "focus:border-kumo-line focus:z-2 focus:outline focus:-outline-offset-1",
                          ].join(" ")
                        : // Container mode: kill all focus indicators — the container handles them
                          // z-[1] lifts the input above the invisible label overlay so cursor/selection work
                          "relative z-1 shadow-none ring-0! outline-none focus:ring-0! focus:outline-none",
                    props.className,
                )}
            />
        );
    },
    { displayName: "InputGroup.Input" },
);
