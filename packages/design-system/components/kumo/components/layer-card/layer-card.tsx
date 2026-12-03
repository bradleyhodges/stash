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

const LAYER_CARD_SURFACE_CLASSES = cn("box bg-kumo-elevated! rounded-xl p-0!");
const LAYER_CARD_LAYERED_ROOT_CLASSES = cn(
    "bg-kumo-elevated ring-kumo-hairline flex w-full flex-col overflow-hidden rounded-xl text-base ring",
);
const LAYER_CARD_SECONDARY_CLASSES = cn(
    "bg-kumo-elevated text-kumo-subtle flex items-center gap-2 rounded-t-xl px-4 py-2.5 text-base font-[600]",
);
const LAYER_CARD_PRIMARY_CLASSES = cn(
    "ring-kumo-fill relative flex flex-col gap-2 overflow-hidden rounded-xl bg-white! p-4 pr-3 text-inherit no-underline ring",
);

export type KumoLayerCardVariantsProps = Record<never, never>;

function layerCardVariants(_props: KumoLayerCardVariantsProps = {}) {
    return cn(LAYER_CARD_SURFACE_CLASSES);
}

function hasLayerCardSections(children: ReactNode): boolean {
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
}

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
    function LayerCard({
        children,
        className,
        render,
        ref,
        ...props
    }: LayerCardProps & { ref?: Ref<HTMLDivElement> }) {
        const hasStructuredLayers = hasLayerCardSections(children);

        const defaultProps: useRender.ElementProps<"div"> = {
            className: cn(
                hasStructuredLayers
                    ? LAYER_CARD_LAYERED_ROOT_CLASSES
                    : layerCardVariants(),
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

function LayerCardSecondary({
    children,
    className,
    icon: Icon,
    iconClassName,
    ...props
}: LayerCardSectionProps & {
    icon?: TablerIcon | undefined;
    iconClassName?: string | undefined;
}) {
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
}

function LayerCardPrimary({
    children,
    className,
    ...props
}: LayerCardSectionProps) {
    return (
        <div className={cn(LAYER_CARD_PRIMARY_CLASSES, className)} {...props}>
            {children}
        </div>
    );
}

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
