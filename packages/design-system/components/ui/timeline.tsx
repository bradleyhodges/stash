"use client";

import { cn } from "@repo/design-system/lib/utils";
import { Slot } from "radix-ui";
import * as React from "react";

// Types
interface TimelineContextValue {
    activeStep: number;
    setActiveStep: (step: number) => void;
    highlightNextStep: boolean;
}

// Context
const TimelineContext = React.createContext<TimelineContextValue | undefined>(
    undefined,
);

const useTimeline = () => {
    const context = React.use(TimelineContext);
    if (!context) {
        throw new Error("useTimeline must be used within a Timeline");
    }

    return context;
};

// Components
interface TimelineProps extends React.HTMLAttributes<HTMLDivElement> {
    defaultValue?: number;
    value?: number;
    onValueChange?: (value: number) => void;
    orientation?: "horizontal" | "vertical";
    /**
     * When `true`, the separator of the first non-completed step (the step
     * immediately after the last completed step) renders an animated gradient
     * that travels along the separator to indicate the next step is in
     * progress.
     */
    highlightNextStep?: boolean;
}

function Timeline({
    defaultValue = 1,
    value,
    onValueChange,
    orientation = "vertical",
    highlightNextStep = false,
    className,
    ...props
}: TimelineProps) {
    const [activeStep, setInternalStep] = React.useState(defaultValue);

    const setActiveStep = React.useCallback(
        (step: number) => {
            if (value === undefined) {
                setInternalStep(step);
            }
            onValueChange?.(step);
        },
        [value, onValueChange],
    );

    const currentStep = value ?? activeStep;
    const contextValue = React.useMemo(
        () => ({
            activeStep: currentStep,
            setActiveStep,
            highlightNextStep,
        }),
        [currentStep, setActiveStep, highlightNextStep],
    );

    return (
        <TimelineContext.Provider value={contextValue}>
            <div
                data-slot="timeline"
                className={cn(
                    "group/timeline flex data-[orientation=horizontal]:w-full data-[orientation=horizontal]:flex-row data-[orientation=vertical]:flex-col",
                    className,
                )}
                data-orientation={orientation}
                {...props}
            />
        </TimelineContext.Provider>
    );
}

// TimelineContent
function TimelineContent({
    className,
    ...props
}: React.HTMLAttributes<HTMLDivElement>) {
    return (
        <div
            data-slot="timeline-content"
            className={cn("text-sm text-muted-foreground", className)}
            {...props}
        />
    );
}

// TimelineDate
interface TimelineDateProps extends React.HTMLAttributes<HTMLTimeElement> {
    asChild?: boolean;
    dateTime?: string;
}

function TimelineDate({
    asChild = false,
    className,
    dateTime,
    ...props
}: TimelineDateProps) {
    const Comp = asChild ? Slot.Root : "time";

    return (
        <Comp
            data-slot="timeline-date"
            className={cn(
                "mb-1 block text-xs font-medium text-muted-foreground group-data-[orientation=vertical]/timeline:max-sm:h-4",
                className,
            )}
            dateTime={dateTime}
            {...props}
        />
    );
}

// TimelineHeader
function TimelineHeader({
    className,
    ...props
}: React.HTMLAttributes<HTMLDivElement>) {
    return (
        <div data-slot="timeline-header" className={cn(className)} {...props} />
    );
}

// TimelineIndicator
interface TimelineIndicatorProps extends React.HTMLAttributes<HTMLDivElement> {
    asChild?: boolean;
}

function TimelineIndicator({
    asChild = false,
    className,
    children,
    ...props
}: TimelineIndicatorProps) {
    return (
        <div
            data-slot="timeline-indicator"
            className={cn(
                "absolute size-4 rounded-full border-3 border-primary/20 group-data-completed/timeline-item:border-primary group-data-[orientation=horizontal]/timeline:-top-6 group-data-[orientation=horizontal]/timeline:left-0 group-data-[orientation=horizontal]/timeline:-translate-y-1/2 group-data-[orientation=vertical]/timeline:top-0 group-data-[orientation=vertical]/timeline:-left-9 group-data-[orientation=vertical]/timeline:-translate-x-1/2",
                className,
            )}
            aria-hidden="true"
            {...props}
        >
            {children}
        </div>
    );
}

// TimelineItem
interface TimelineItemProps extends React.HTMLAttributes<HTMLDivElement> {
    step: number;
}

function TimelineItem({ step, className, ...props }: TimelineItemProps) {
    const { activeStep, highlightNextStep } = useTimeline();

    const isNextStep = highlightNextStep && step === activeStep;

    return (
        <div
            data-slot="timeline-item"
            className={cn(
                "group/timeline-item relative flex flex-1 flex-col gap-0.5 group-data-[orientation=horizontal]/timeline:mt-8 group-data-[orientation=horizontal]/timeline:not-last:pe-8 group-data-[orientation=vertical]/timeline:ms-16 group-data-[orientation=vertical]/timeline:not-last:pb-12 has-[+[data-completed]]:**:data-[slot=timeline-separator]:bg-primary",
                className,
            )}
            data-completed={step <= activeStep || undefined}
            data-next-step={isNextStep || undefined}
            {...props}
        />
    );
}

// TimelineSeparator
function TimelineSeparator({
    className,
    ...props
}: React.HTMLAttributes<HTMLDivElement>) {
    return (
        <div
            data-slot="timeline-separator"
            className={cn(
                "absolute self-start bg-primary/10 group-last/timeline-item:hidden group-data-[orientation=horizontal]/timeline:-top-6 group-data-[orientation=horizontal]/timeline:h-0.5 group-data-[orientation=horizontal]/timeline:w-[calc(100%-1rem-0.25rem)] group-data-[orientation=horizontal]/timeline:translate-x-4.5 group-data-[orientation=horizontal]/timeline:-translate-y-1/2 group-data-[orientation=vertical]/timeline:-left-9 group-data-[orientation=vertical]/timeline:h-[calc(100%-1rem-0.35rem)] group-data-[orientation=vertical]/timeline:w-0.75 group-data-[orientation=vertical]/timeline:-translate-x-1/2 group-data-[orientation=vertical]/timeline:translate-y-4.5",
                className,
            )}
            aria-hidden="true"
            {...props}
        />
    );
}

// TimelineTitle
function TimelineTitle({
    children,
    className,
    ...props
}: React.HTMLAttributes<HTMLHeadingElement>) {
    return (
        <h3
            data-slot="timeline-title"
            className={cn("text-sm font-medium", className)}
            {...props}
        >
            {children}
        </h3>
    );
}

export {
    Timeline,
    TimelineContent,
    TimelineDate,
    TimelineHeader,
    TimelineIndicator,
    TimelineItem,
    TimelineSeparator,
    TimelineTitle,
};
