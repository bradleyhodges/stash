import { Info } from "@phosphor-icons/react";
import type { ReactNode } from "react";

import { cn } from "../../utils/cn";
import { Button } from "../button/button";
import { Tooltip } from "../tooltip/tooltip";
import {
    type KumoLabelVariantsProps,
    labelContentVariants,
    labelVariants,
} from "./label.variants";

/**
 * Label component props.
 *
 * @example
 * ```tsx
 * <Label>Email</Label>
 * <Label showOptional>Middle Name</Label>
 * <Label tooltip="We'll use this to send you updates">Email</Label>
 * ```
 */
interface LabelContentProps extends KumoLabelVariantsProps {
    /** The label content — can be a string or any React node. */
    children: ReactNode;
    /** When `true`, shows gray "(optional)" text after the label. */
    showOptional?: boolean;
    /** Additional CSS classes merged via `cn()`. */
    className?: string;
    /** The id of the form element this label is associated with */
    htmlFor?: string;
}

/** Use LabelWithTooltip around the outer label when composing its text through asContent. */
export type LabelProps = LabelContentProps &
    (
        | { asContent: true; tooltip?: never }
        | { asContent?: false; tooltip?: ReactNode }
    );

/** Place help beside the associated label so its button remains an independent control. */
export const LabelWithTooltip = ({
    children,
    tooltip,
}: {
    children: ReactNode;
    tooltip?: ReactNode;
}) =>
    tooltip ? (
        <span className={labelContentVariants()}>
            {children}
            <Tooltip
                content={tooltip}
                render={
                    <Button
                        type="button"
                        variant="ghost"
                        size="xs"
                        shape="square"
                        aria-label="More information"
                    >
                        <Info className="size-4" />
                    </Button>
                }
            />
        </span>
    ) : (
        children
    );

/**
 * Label component for form fields.
 *
 * Provides a standardized way to display labels with optional indicators:
 * - Optional indicator: gray "(optional)" text when `showOptional={true}`
 * - Tooltip: info icon with hover tooltip for additional context
 *
 * @example
 * // Basic label
 * <Label>Email</Label>
 *
 * @example
 * // Optional field with indicator
 * <Label showOptional>Middle Name</Label>
 *
 * @example
 * // With tooltip
 * <Label tooltip="We'll use this to send you updates">Email</Label>
 *
 * @example
 * // With ReactNode children
 * <Label>
 *   <span>Custom label with <strong>bold</strong> text</span>
 * </Label>
 */
export function Label({
    children,
    showOptional = false,
    tooltip,
    className,
    htmlFor,
    asContent = false,
}: LabelProps) {
    const content = (
        <>
            {children}
            {showOptional && (
                <span className="text-kumo-subtle font-normal">(optional)</span>
            )}
        </>
    );

    // When used as content inside another styled element, just render inline
    if (asContent) {
        return (
            <span className={cn(labelContentVariants(), className)}>
                {content}
            </span>
        );
    }

    // When used standalone, render as <label> for accessibility
    return (
        <LabelWithTooltip tooltip={tooltip}>
            <label
                htmlFor={htmlFor}
                className={cn(
                    labelVariants(),
                    labelContentVariants(),
                    className,
                )}
            >
                {content}
            </label>
        </LabelWithTooltip>
    );
}

Label.displayName = "Label";
