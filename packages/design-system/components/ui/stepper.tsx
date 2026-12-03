"use client";

import { Slot } from "@radix-ui/react-slot";
import { cn } from "@repo/design-system/lib/utils";
import { CheckIcon, LoaderCircleIcon } from "lucide-react";
import * as React from "react";
import { createContext, use } from "react";

// Types
type StepperContextValue = {
    activeStep: number;
    setActiveStep: (step: number) => void;
    orientation: "horizontal" | "vertical";
};

type StepItemContextValue = {
    step: number;
    state: StepState;
    isDisabled: boolean;
    isLoading: boolean;
};

type StepState = "active" | "completed" | "inactive" | "loading";

// Contexts
const StepperContext = createContext<StepperContextValue | undefined>(
    undefined,
);
const StepItemContext = createContext<StepItemContextValue | undefined>(
    undefined,
);

const useStepper = () => {
    const context = use(StepperContext);
    if (!context) {
        throw new Error("useStepper must be used within a Stepper");
    }
    return context;
};

const useStepItem = () => {
    const context = use(StepItemContext);
    if (!context) {
        throw new Error("useStepItem must be used within a StepperItem");
    }
    return context;
};

// Components
interface StepperProps extends React.HTMLAttributes<HTMLDivElement> {
    defaultValue?: number;
    value?: number;
    onValueChange?: (value: number) => void;
    orientation?: "horizontal" | "vertical";
}

function Stepper({
    defaultValue = 0,
    value,
    onValueChange,
    orientation = "horizontal",
    className,
    ...props
}: StepperProps) {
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
    const stepperContextValue = React.useMemo(
        () => ({
            activeStep: currentStep,
            setActiveStep,
            orientation,
        }),
        [currentStep, setActiveStep, orientation],
    );

    return (
        <StepperContext.Provider value={stepperContextValue}>
            <div
                data-slot="stepper"
                className={cn(
                    "group/stepper inline-flex data-[orientation=horizontal]:w-full data-[orientation=horizontal]:flex-row data-[orientation=vertical]:flex-col",
                    className,
                )}
                data-orientation={orientation}
                {...props}
            />
        </StepperContext.Provider>
    );
}

// StepperItem
interface StepperItemProps extends React.HTMLAttributes<HTMLDivElement> {
    step: number;
    completed?: boolean;
    disabled?: boolean;
    loading?: boolean;
}

function StepperItem({
    step,
    completed = false,
    disabled = false,
    loading = false,
    className,
    children,
    ...props
}: StepperItemProps) {
    const { activeStep } = useStepper();

    const state: StepState =
        completed || step < activeStep
            ? "completed"
            : activeStep === step
              ? "active"
              : "inactive";

    const isLoading = loading && step === activeStep;
    const stepItemContextValue = React.useMemo(
        () => ({ step, state, isDisabled: disabled, isLoading }),
        [step, state, disabled, isLoading],
    );

    return (
        <StepItemContext.Provider value={stepItemContextValue}>
            <div
                data-slot="stepper-item"
                className={cn(
                    "group/step flex items-center group-data-[orientation=horizontal]/stepper:flex-row group-data-[orientation=vertical]/stepper:flex-col",
                    className,
                )}
                data-state={state}
                {...(isLoading ? { "data-loading": true } : {})}
                {...props}
            >
                {children}
            </div>
        </StepItemContext.Provider>
    );
}

// StepperTrigger
interface StepperTriggerProps
    extends React.ButtonHTMLAttributes<HTMLButtonElement> {
    asChild?: boolean;
}

/** Composes navigation with the caller's click handlers for native and slotted triggers. */
const StepperTrigger = ({
    asChild = false,
    className,
    children,
    disabled,
    onClick,
    onClickCapture,
    ...props
}: StepperTriggerProps) => {
    const { setActiveStep } = useStepper();
    const { step, isDisabled } = useStepItem();
    const blocked = isDisabled || disabled;

    const activate: React.MouseEventHandler<HTMLButtonElement> = (event) => {
        if (blocked) return;

        onClick?.(event);
        if (!event.defaultPrevented) setActiveStep(step);
    };

    const capture: React.MouseEventHandler<HTMLButtonElement> = (event) => {
        if (blocked) {
            event.preventDefault();
            event.stopPropagation();
            return;
        }

        onClickCapture?.(event);
    };

    if (asChild) {
        return (
            <Slot
                {...props}
                data-slot="stepper-trigger"
                className={className}
                aria-disabled={blocked || props["aria-disabled"]}
                tabIndex={blocked ? -1 : props.tabIndex}
                onClickCapture={capture}
                onClick={activate}
            >
                {children}
            </Slot>
        );
    }

    return (
        <button
            {...props}
            data-slot="stepper-trigger"
            data-haptic="selection"
            className={cn(
                "inline-flex items-center gap-3 rounded-full outline-none focus-visible:z-10 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50",
                className,
            )}
            onClickCapture={capture}
            onClick={activate}
            disabled={blocked}
            type="button"
        >
            {children}
        </button>
    );
};

// StepperIndicator
interface StepperIndicatorProps extends React.HTMLAttributes<HTMLSpanElement> {
    asChild?: boolean;
}

/** Render the indicator or apply its state and styling to a supplied child. */
const StepperIndicator = ({
    asChild = false,
    className,
    children,
    ...props
}: StepperIndicatorProps) => {
    const { state, step, isLoading } = useStepItem();
    const Component = asChild ? Slot : "span";

    return (
        <Component
            data-slot="stepper-indicator"
            className={cn(
                "relative flex size-6 shrink-0 items-center justify-center rounded-full bg-slate-200 text-xs font-medium text-muted-foreground data-[state=active]:bg-primary data-[state=active]:text-primary-foreground data-[state=completed]:bg-primary data-[state=completed]:text-primary-foreground",
                className,
            )}
            data-state={state}
            {...props}
        >
            {asChild ? (
                children
            ) : (
                <>
                    <span className="transition-[scale,opacity] group-data-loading/step:scale-0 group-data-loading/step:opacity-0 group-data-loading/step:transition-none group-data-[state=completed]/step:scale-0 group-data-[state=completed]/step:opacity-0">
                        {step}
                    </span>
                    <CheckIcon
                        className="absolute scale-0 opacity-0 transition-[scale,opacity] group-data-[state=completed]/step:scale-100 group-data-[state=completed]/step:opacity-100"
                        size={16}
                        aria-hidden="true"
                    />
                    {isLoading && (
                        <span className="absolute transition-[scale,opacity]">
                            <LoaderCircleIcon
                                className="animate-spin"
                                size={14}
                                aria-hidden="true"
                            />
                        </span>
                    )}
                </>
            )}
        </Component>
    );
};

// StepperTitle
function StepperTitle({
    children,
    className,
    ...props
}: React.HTMLAttributes<HTMLHeadingElement>) {
    return (
        <h3
            data-slot="stepper-title"
            className={cn("text-sm font-medium", className)}
            {...props}
        >
            {children}
        </h3>
    );
}

// StepperDescription
function StepperDescription({
    className,
    ...props
}: React.HTMLAttributes<HTMLParagraphElement>) {
    return (
        <p
            data-slot="stepper-description"
            className={cn("text-sm text-muted-foreground", className)}
            {...props}
        />
    );
}

// StepperSeparator
function StepperSeparator({
    className,
    ...props
}: React.HTMLAttributes<HTMLDivElement>) {
    return (
        <div
            data-slot="stepper-separator"
            className={cn(
                "m-0.5 bg-kumo-muted group-data-[orientation=horizontal]/stepper:h-0.5 group-data-[orientation=horizontal]/stepper:w-full group-data-[orientation=horizontal]/stepper:flex-1 group-data-[orientation=vertical]/stepper:h-12 group-data-[orientation=vertical]/stepper:w-0.5 group-data-[state=completed]/step:bg-primary",
                className,
            )}
            {...props}
        />
    );
}

export {
    Stepper,
    StepperDescription,
    StepperIndicator,
    StepperItem,
    StepperSeparator,
    StepperTitle,
    StepperTrigger,
};
