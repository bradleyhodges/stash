import React, { type PropsWithChildren, type ReactNode, use } from "react";

import { cn } from "../../utils/cn";
import { Button as ButtonExternal, type ButtonProps } from "../button/button";
import type { KumoInputSize } from "../input/input";
import { type KumoTooltipSide, Tooltip } from "../tooltip/tooltip";
import {
    INPUT_GROUP_SIZE,
    InputGroupAddonContext,
    useInputGroupContext,
} from "./context";

/**
 * In container mode, buttons render "one size down" so they stay visually
 * subordinate to the input.  In individual mode the size passes through
 * unchanged (pagination / toolbar buttons should match the input height).
 */
const COMPACT_BUTTON_SIZE: Record<KumoInputSize, KumoInputSize> = {
    xs: "xs",
    sm: "xs",
    base: "sm",
    lg: "base",
};

export type InputGroupButtonProps = ButtonProps & {
    /**
     * When provided, wraps the button in a `Tooltip` showing this content on hover.
     * Automatically sets `aria-label` from a string value when no `aria-label` is set.
     *
     * @example
     * ```tsx
     * <InputGroup.Addon align="end">
     *   <InputGroup.Button tooltip="Query language help" aria-label="Query language help">
     *     <QuestionIcon size={16} />
     *   </InputGroup.Button>
     * </InputGroup.Addon>
     * ```
     */
    tooltip?: ReactNode;
    /**
     * Preferred side for the tooltip popup.
     * @default "bottom"
     */
    tooltipSide?: KumoTooltipSide;
};

type ButtonContext = ReturnType<typeof useInputGroupContext>;

function resolveButtonOptions(
    context: ButtonContext,
    input: {
        disabled: ButtonProps["disabled"];
        variant: ButtonProps["variant"];
        size: ButtonProps["size"];
        tooltip: ReactNode;
        ariaLabel: string | undefined;
    },
) {
    const isIndividual =
        context?.focusMode === "individual" || context?.focusMode === "hybrid";

    return {
        isIndividual,
        disabled: input.disabled ?? context?.disabled,
        variant: input.variant ?? "ghost",
        size:
            input.size ??
            (isIndividual
                ? (context?.size ?? "sm")
                : (COMPACT_BUTTON_SIZE[context?.size ?? "base"] ?? "sm")),
        ariaLabel:
            typeof input.tooltip === "string" && !input.ariaLabel
                ? input.tooltip
                : undefined,
        iconSize: context
            ? INPUT_GROUP_SIZE[context.size ?? "base"].iconSize
            : undefined,
    };
}

function sizeButtonIcon(
    icon: ButtonProps["icon"],
    contextIconSize: number | undefined,
) {
    return icon &&
        contextIconSize &&
        (typeof icon === "function" ||
            (typeof icon === "object" &&
                icon !== null &&
                !React.isValidElement(icon)))
        ? React.createElement(icon as React.ComponentType<{ size?: number }>, {
              size: contextIconSize,
          })
        : icon;
}

function warnButtonUsage(
    context: ButtonContext,
    effectiveVariant: ButtonProps["variant"],
    size: ButtonProps["size"],
    isInsideAddon: boolean,
) {
    if (
        process.env.NODE_ENV !== "production" &&
        context &&
        effectiveVariant === "ghost" &&
        !isInsideAddon
    ) {
        console.warn(
            "InputGroup.Button: Ghost buttons should be wrapped in <InputGroup.Addon> for correct spacing.",
        );
    }

    if (
        process.env.NODE_ENV !== "production" &&
        context &&
        size !== undefined
    ) {
        console.warn(
            "InputGroup.Button: Set `size` on <InputGroup> instead of <InputGroup.Button>.",
        );
    }
}

/**
 * Button for secondary actions rendered inside `InputGroup.Addon`
 * (toggle, copy, help).
 *
 * In `focusMode="container"` (default), renders as a compact ghost button
 * subordinate to the input. In `focusMode="individual"`, renders as a full
 * standalone button with its own focus ring, matching toolbar/pagination usage.
 *
 * Pass a `tooltip` prop to show a tooltip on hover.
 */
export const Button = Object.assign(
    function InputGroupButton({
        children,
        className,
        variant,
        size,
        disabled,
        tooltip,
        tooltipSide = "bottom",
        icon,
        ref,
        ...props
    }: PropsWithChildren<InputGroupButtonProps> & {
        ref?: React.Ref<HTMLButtonElement>;
    }) {
        const context = useInputGroupContext("Button");
        const isInsideAddon = use(InputGroupAddonContext);
        const options = resolveButtonOptions(context, {
            disabled,
            variant,
            size,
            tooltip,
            ariaLabel: props["aria-label"],
        });
        warnButtonUsage(context, options.variant, size, isInsideAddon);
        const sizedIcon = sizeButtonIcon(icon, options.iconSize);
        const btn = (
            <ButtonExternal
                ref={ref}
                type="button"
                disabled={options.disabled}
                aria-label={options.ariaLabel}
                {...props}
                icon={sizedIcon}
                variant={options.variant}
                // Individual: use the group's size directly so buttons match the input height.
                // Container: render one size down so the button stays subordinate to the input.
                size={options.size}
                className={cn(
                    // Ensure clicks register even when parent has pointer-events-none (e.g. disabled overlay)
                    "pointer-events-auto",
                    // Individual mode: each button owns its own border and focus indicator
                    options.isIndividual && [
                        // Own border replaces the container's shared ring; force full height
                        "border-kumo-line relative h-full! rounded-none border ring-0",
                        // Inherit border-radius only on outer edges; inner edges are flat
                        "first:rounded-l-[inherit] last:rounded-r-[inherit]",
                        // Collapse double borders between adjacent elements
                        "not-first:border-l-0",
                        // Hovered element renders above idle siblings to show full border
                        "hover:z-1",
                        // Focused element renders above hovered siblings for focus indicator
                        "focus:border-kumo-line focus:z-2 focus:outline focus:-outline-offset-1",
                        // Suppress the base Button's focus ring so only our outline shows
                        "focus-visible:ring-kumo-focus focus-visible:ring-2",
                        // Match the group's disabled visual treatment
                        "disabled:bg-kumo-overlay disabled:text-kumo-inactive!",
                    ],
                    className,
                )}
            >
                {children}
            </ButtonExternal>
        );

        if (tooltip) {
            return (
                <Tooltip content={tooltip} side={tooltipSide} asChild>
                    {btn}
                </Tooltip>
            );
        }

        return btn;
    },
    { displayName: "InputGroup.Button" },
);
