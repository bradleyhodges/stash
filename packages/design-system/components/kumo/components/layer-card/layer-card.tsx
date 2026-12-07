import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import type { TablerIcon } from "@tabler/icons-react";
import {
    Children,
    type ComponentPropsWithoutRef,
    Fragment,
    isValidElement,
    type ReactElement,
    type ReactNode,
    type Ref,
} from "react";

import { cn } from "../../utils/cn";

const LAYER_CARD_SURFACE_CLASSES = "box rounded-xl bg-kumo-elevated p-0";
const LAYER_CARD_LAYERED_ROOT_CLASSES = cn(
    "flex w-full flex-col overflow-hidden rounded-xl bg-kumo-elevated text-base ring ring-kumo-hairline",
);
const LAYER_CARD_SECONDARY_CLASSES = cn(
    "flex items-center gap-2 rounded-t-xl bg-kumo-elevated px-4 py-2.5 text-base font-[600] text-kumo-subtle",
);
const LAYER_CARD_PRIMARY_CLASSES = cn(
    "relative flex flex-col gap-2 overflow-hidden rounded-xl bg-white p-4 pr-3 text-inherit no-underline ring ring-kumo-fill",
);

export type KumoLayerCardVariantsProps = Record<never, never>;

/** Detect structured card sections, including sections inside fragments. */
const hasLayerCardSections = (children: ReactNode): boolean => {
    return Children.toArray(children).some((child): boolean => {
        if (!isValidElement(child)) {
            return false;
        }

        if (
            child.type === LayerCardPrimary ||
            child.type === LayerCardSecondary
        ) {
            return true;
        }

        if (child.type === Fragment) {
            const fragmentChild = child as ReactElement<{
                children?: ReactNode;
            }>;

            return hasLayerCardSections(fragmentChild.props.children);
        }

        return false;
    });
};

/**
 * LayerCard component props.
 *
 * @example
 * ```tsx
 * <LayerCard className="p-4">
 *   Get started with Kumo
 * </LayerCard>
 *
 * <LayerCard>
 *   <LayerCard.Secondary>Next Steps</LayerCard.Secondary>
 *   <LayerCard.Primary>Get started with Kumo</LayerCard.Primary>
 * </LayerCard>
 * ```
 */
export type LayerCardProps = useRender.ComponentProps<"div"> &
    KumoLayerCardVariantsProps;

export type LayerCardSectionProps = ComponentPropsWithoutRef<"div">;

/**
 * Card container for both simple surfaces and layered layouts.
 *
 * Render children directly for a single-surface card, or use
 * `LayerCard.Secondary` and `LayerCard.Primary` for the layered card treatment.
 *
 * @example
 * ```tsx
 * <LayerCard className="rounded-lg p-4">Card content</LayerCard>
 * ```
 *
 * @example
 * ```tsx
 * <LayerCard>
 *   <LayerCard.Secondary>Getting Started</LayerCard.Secondary>
 *   <LayerCard.Primary>Quick start guide</LayerCard.Primary>
 * </LayerCard>
 * ```
 */
const LayerCardRoot = Object.assign(
    ({
        children,
        className,
        render,
        ref,
        ...props
    }: LayerCardProps & { ref?: Ref<HTMLDivElement> }): ReactElement => {
        const hasStructuredLayers = hasLayerCardSections(children);

        const defaultProps: useRender.ElementProps<"div"> = {
            className: cn(
                hasStructuredLayers
                    ? LAYER_CARD_LAYERED_ROOT_CLASSES
                    : LAYER_CARD_SURFACE_CLASSES,
                className,
            ),
        };

        return useRender({
            defaultTagName: "div",
            render,
            ref,
            props: mergeProps<"div">(defaultProps, props, { children }),
        });
    },
    { displayName: "LayerCard" },
);

/** Render the secondary strip and its optional icon above the primary surface. */
const LayerCardSecondary = ({
    children,
    className,
    icon: Icon,
    iconClassName,
    ...props
}: LayerCardSectionProps & {
    icon?: TablerIcon | undefined;
    iconClassName?: string | undefined;
}): ReactElement => {
    if (Icon) {
        return (
            <div
                className={cn(
                    LAYER_CARD_SECONDARY_CLASSES,
                    "flex items-center gap-2",
                    className,
                )}
                {...props}
            >
                <Icon
                    aria-hidden="true"
                    className={cn("h-auto w-4", iconClassName)}
                />
                <span>{children}</span>
            </div>
        );
    }

    return (
        <div className={cn(LAYER_CARD_SECONDARY_CLASSES, className)} {...props}>
            {children}
        </div>
    );
};

/** Render the primary surface with caller utilities applied after its defaults. */
const LayerCardPrimary = ({
    children,
    className,
    ...props
}: LayerCardSectionProps): ReactElement => {
    return (
        <div className={cn(LAYER_CARD_PRIMARY_CLASSES, className)} {...props}>
            {children}
        </div>
    );
};

LayerCardSecondary.displayName = "LayerCard.Secondary";
LayerCardPrimary.displayName = "LayerCard.Primary";

type LayerCardComponent = typeof LayerCardRoot & {
    Primary: typeof LayerCardPrimary;
    Secondary: typeof LayerCardSecondary;
};

const LayerCard = Object.assign(LayerCardRoot, {
    Primary: LayerCardPrimary,
    Secondary: LayerCardSecondary,
}) as LayerCardComponent;

export { LayerCard };
