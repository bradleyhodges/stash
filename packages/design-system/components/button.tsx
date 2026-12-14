"use client";

import { type Icon, IconRefresh } from "@tabler/icons-react";
import type * as React from "react";
import { cn } from "../lib/utils";
import { useLinkComponent } from "../lib/utils/link-provider";
import type { SoundHandler } from "../sounds";
import {
    buttonVariants,
    type KumoButtonSize,
    type KumoButtonVariant,
    type KumoButtonVariantsProps,
} from "./button.variants.ts";
import { Spinner } from "./spinner";
import { Tooltip, TooltipContent, TooltipTrigger } from "./tooltip";

export { buttonVariants } from "./button.variants.ts";

const REACT_FORWARD_REF_TYPE = Symbol.for("react.forward_ref");

/**
 * Button component props.
 *
 * Uses a discriminated union on `shape` so that icon-only buttons
 * (`shape="square"` or `shape="circle"`) require an `aria-label`.
 *
 * @example
 * ```tsx
 * <Button variant="primary">Save</Button>
 * <Button variant="secondary" shape="square" icon={PlusIcon} aria-label="Add" />
 * <Button variant="destructive" loading>Deleting...</Button>
 * ```
 */
type ButtonBaseProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
    /** Content rendered inside the button. */
    children?: React.ReactNode;
    /** Additional CSS classes merged via `cn()`. */
    className?: string;
    /** Icon from `@tabler/icons-react` or a React element. Rendered before children. */
    icon?: Icon | React.ReactNode;
    /** Shows a loading spinner and disables interaction. */
    loading?: boolean;
    /** When set, wraps the button in a Tooltip with this content. */
    title?: React.ReactNode;
    /** Press feedback is enabled by default; pass false to keep the button still. */
    animate?: boolean;
};

type ButtonWithTextProps = ButtonBaseProps & {
    shape?: "base";
    size?: KumoButtonSize;
    variant?: KumoButtonVariant;
};

type IconOnlyButtonProps = ButtonBaseProps & {
    shape: "square" | "circle";
    size?: KumoButtonSize;
    variant?: KumoButtonVariant;
    /** Required for icon-only buttons to provide accessible label for screen readers */
    "aria-label": string;
};

export type ButtonProps = (ButtonWithTextProps | IconOnlyButtonProps) & {
    onClickSound?: SoundHandler;
    onFocusSound?: SoundHandler;
};

/**
 * LinkButton component props — renders an anchor styled as a button.
 *
 * @example
 * ```tsx
 * <LinkButton href="/docs" variant="ghost" icon={BookIcon}>Docs</LinkButton>
 * <LinkButton href="https://example.com" external>Visit Site</LinkButton>
 * ```
 */
export type LinkButtonProps = React.AnchorHTMLAttributes<HTMLAnchorElement> &
    KumoButtonVariantsProps & {
        /** Content rendered inside the link button. */
        children?: React.ReactNode;
        /** Additional CSS classes merged via `cn()`. */
        className?: string;
        /** Icon from `@tabler/icons-react` or a React element. Rendered before children. */
        icon?: Icon | React.ReactNode;
        /** When `true`, opens in a new tab with `rel="noopener noreferrer"`. */
        external?: boolean;
        linksExternal?: boolean;
    };

/**
 * Primary action trigger. Supports multiple variants, sizes, shapes, icons, and loading state.
 *
 * @example
 * ```tsx
 * <Button variant="primary">Save</Button>
 * <Button variant="secondary" icon={PlusIcon}>Create Worker</Button>
 * ```
 */
export const Button = ({
    children,
    className,
    disabled,
    loading,
    shape = "base",
    size = "base",
    variant = "secondary",
    animate = true,
    icon: IconComponent,
    title,
    ref,
    onClick,
    onClickSound,
    onFocus,
    onFocusSound,
    ...props
}: ButtonProps & {
    ref?: React.Ref<HTMLButtonElement>;
}): React.ReactElement => {
    const { type, ...restProps } = props;

    // Merge the caller's utilities after the variant and interaction defaults
    const button = (
        <button
            ref={ref}
            className={cn(
                buttonVariants({ variant, size, shape }),
                disabled && "cursor-not-allowed opacity-50",
                "transition-[color,background-color,border-color,box-shadow,scale] duration-150 ease-out motion-reduce:transition-none",
                animate && "motion-safe:enabled:active:scale-[0.96]",
                "font-semibold tracking-[0.005em] will-change-transform",
                "group/button",
                className,
            )}
            disabled={loading || disabled}
            aria-busy={loading || undefined}
            data-slot="kumo-button"
            data-app-button=""
            data-haptic={
                variant === "primary"
                    ? "medium"
                    : variant === "destructive"
                      ? "warning"
                      : undefined
            }
            type={type ?? "button"}
            {...restProps}
            onClick={(event) => {
                onClick?.(event);
                if (!event.defaultPrevented) onClickSound?.();
            }}
            onFocus={(event) => {
                onFocus?.(event);
                if (!event.defaultPrevented) onFocusSound?.();
            }}
        >
            {loading ? (
                <Spinner size={size === "lg" ? 16 : 14} />
            ) : (
                <IconSlot
                    icon={IconComponent}
                    className={cn(
                        "size-4",
                        variant === "primary" &&
                            "opacity-50 transition-opacity duration-200 ease-in-out group-hover/button:opacity-100 motion-reduce:transition-none",
                    )}
                />
            )}

            {children != null && <span className="contents">{children}</span>}
        </button>
    );

    if (title)
        return (
            <Tooltip>
                <TooltipTrigger render={button} />

                <TooltipContent>{title}</TooltipContent>
            </Tooltip>
        );

    return button;
};

/**
 * Square button with a rotating arrows icon, used to trigger data refresh actions.
 *
 * @example
 * ```tsx
 * <RefreshButton loading={isRefreshing} onClick={refresh} />
 * ```
 */
export const RefreshButton = ({
    "aria-label": ariaLabel = "Refresh",
    loading,
    ...props
}: ButtonProps): React.ReactElement => (
    <Button
        shape="square"
        aria-label={ariaLabel}
        {...props}
        disabled={loading || props.disabled}
        aria-busy={loading || props["aria-busy"]}
    >
        <IconRefresh
            stroke={2}
            className={cn({
                "animate-refresh": loading,
                "size-4.5": props.size === "base" || !props.size,
                "size-4": props.size === "sm",
                "size-5": props.size === "lg",
            })}
        />
    </Button>
);

/**
 * Anchor element styled as a button. Integrates with `LinkProvider` for framework routing.
 *
 * @example
 * ```tsx
 * <LinkButton href="/settings" variant="ghost">Settings</LinkButton>
 * ```
 */
export const LinkButton = ({
    children,
    className,
    external,
    href,
    shape = "base",
    size = "base",
    variant = "ghost",
    icon: IconComponent,
    ref,
    ...props
}: LinkButtonProps & {
    ref?: React.Ref<HTMLAnchorElement>;
}): React.ReactElement => {
    const LinkComponent = useLinkComponent();

    const externalProps = external
        ? { target: "_blank", rel: "noopener noreferrer" }
        : {};

    return (
        <LinkComponent
            ref={ref}
            className={cn(
                buttonVariants({ variant, size, shape }),
                "flex items-center no-underline",
                className,
            )}
            href={href}
            to={typeof href === "string" ? href : undefined}
            {...props}
            {...externalProps}
        >
            <IconSlot icon={IconComponent} />

            {children}
        </LinkComponent>
    );
};

/** Renders Tabler components alongside ready-to-render React nodes. */
const IconSlot = ({
    icon,
    className,
    ...props
}: {
    icon?: Icon | React.ReactNode;
    className?: string;
    props?: React.SVGProps<SVGSVGElement>;
}): React.ReactNode => {
    if (!isIconComponent(icon)) return icon;

    const IconComponent = icon;

    return (
        <IconComponent
            data-slot="icon"
            className={cn("size-4", className)}
            {...props}
        />
    );
};

const isIconComponent = (icon: Icon | React.ReactNode): icon is Icon =>
    typeof icon === "function" ||
    (icon != null &&
        typeof icon === "object" &&
        "$$typeof" in icon &&
        icon.$$typeof === REACT_FORWARD_REF_TYPE);
