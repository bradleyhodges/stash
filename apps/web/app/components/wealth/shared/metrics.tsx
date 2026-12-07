import { cn } from "@repo/design-system/lib/utils";
import type { ComponentProps, JSX, ReactNode } from "react";
import { InfoPopover } from "./info-popover";
import styles from "./workspace-motion.module.css";

export interface MetricsItemProps {
    label: string;
    value: ReactNode;
    detail?: string;
    valueClassName?: string;
    nakedValue?: boolean;
    help?: string;
}

export const Metrics = ({
    items,
    className,
    children,
    ...props
}: ComponentProps<"dl"> & { items?: MetricsItemProps[] }): JSX.Element => (
    <dl
        className={cn(
            styles.metrics,
            "grid grid-cols-2 overflow-hidden rounded-lg border border-kumo-line bg-background lg:flex",
            className,
        )}
        {...props}
    >
        {children
            ? children
            : items?.map((item) => (
                  <MetricsItem key={item.label} item={item} />
              ))}
    </dl>
);

export const MetricsItem = ({
    item,
    children,
    className,
    ...props
}: ComponentProps<"div"> & {
    item?: MetricsItemProps;
    children?: ReactNode;
}): JSX.Element => (
    <div
        className={cn(
            "min-w-0 flex-1 border-kumo-line p-4 last:odd:col-span-2 even:border-l max-lg:nth-[n+3]:border-t lg:border-l lg:p-5 lg:first:border-l-0",
            className,
        )}
        {...props}
    >
        {children ? (
            children
        ) : (
            <>
                {item?.label && (
                    <MetricsItemTitle label={item?.label} help={item?.help} />
                )}

                {item?.value && (
                    <MetricsItemValue
                        value={item?.value}
                        className={item?.valueClassName}
                    />
                )}

                {item?.detail && <MetricsItemDetail detail={item?.detail} />}
            </>
        )}
    </div>
);

export const MetricsItemTitle = ({
    label,
    help,
    children,
    className,
    ...props
}: ComponentProps<"dt"> &
    Pick<MetricsItemProps, "label" | "help"> & {
        children?: ReactNode;
    }): JSX.Element => (
    <dt
        className={cn(
            "flex min-h-3 items-center gap-1 text-sm font-medium text-kumo-subtle",
            className,
        )}
        {...props}
    >
        {children ? (
            children
        ) : (
            <>
                {label}

                {help && <InfoPopover title={label}>{help}</InfoPopover>}
            </>
        )}
    </dt>
);

export const MetricsItemValue = ({
    value,
    children,
    className,
    ...props
}: ComponentProps<"dd"> & {
    value: ReactNode;
    children?: ReactNode;
}): JSX.Element => (
    <dd
        className={cn(
            "mt-2 text-2xl leading-tight font-semibold tracking-tight tabular-nums",
            className,
        )}
        {...props}
    >
        {children ? children : value}
    </dd>
);

const MetricsItemDetail = ({
    detail,
    children,
    className,
    ...props
}: ComponentProps<"p"> & {
    detail: string;
    children?: ReactNode;
}) => (
    <p
        className={cn("mt-1 text-xs leading-5 text-kumo-subtle", className)}
        {...props}
    >
        {children ? children : detail}
    </p>
);
