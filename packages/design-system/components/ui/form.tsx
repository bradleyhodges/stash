"use client";

import { Label } from "@repo/design-system/components/label";
import { cn } from "@repo/design-system/lib/utils";
import type { Label as LabelPrimitive } from "radix-ui";
import { Slot } from "radix-ui";
import * as React from "react";
import {
    Controller,
    type ControllerProps,
    type FieldPath,
    type FieldValues,
    FormProvider,
    useFormContext,
    useFormState,
} from "react-hook-form";

const Form = FormProvider;

type FormFieldContextValue<
    TFieldValues extends FieldValues = FieldValues,
    TName extends FieldPath<TFieldValues> = FieldPath<TFieldValues>,
> = {
    name: TName;
    required: boolean;
};

const FormFieldContext = React.createContext<FormFieldContextValue | null>(
    null,
);

const FormField = <
    TFieldValues extends FieldValues = FieldValues,
    TName extends FieldPath<TFieldValues> = FieldPath<TFieldValues>,
>({
    required,
    ...props
}: ControllerProps<TFieldValues, TName> & { required?: boolean }) => {
    const contextValue = React.useMemo(
        () => ({
            name: props.name,
            required: required ?? !!props.rules?.required,
        }),
        [props.name, props.rules?.required, required],
    );

    return (
        <FormFieldContext.Provider value={contextValue}>
            <Controller {...props} />
        </FormFieldContext.Provider>
    );
};

/** Resolve the field and its validation state inside the required providers. */
const useFormField = () => {
    const fieldContext = React.use(FormFieldContext);
    const itemContext = React.use(FormItemContext);
    const formContext = useFormContext();

    if (!fieldContext) {
        throw new Error("useFormField should be used within <FormField>");
    }
    if (!itemContext || !formContext)
        throw new Error(
            "useFormField should be used within <Form> and <FormItem>",
        );

    const formState = useFormState({
        control: formContext.control,
        name: fieldContext.name,
    });
    const fieldState = formContext.getFieldState(fieldContext.name, formState);

    const { id } = itemContext;

    return {
        id,
        name: fieldContext.name,
        formItemId: `${id}-form-item`,
        formDescriptionId: `${id}-form-item-description`,
        formMessageId: `${id}-form-item-message`,
        required: fieldContext.required,
        ...fieldState,
    };
};

type FormItemContextValue = {
    id: string;
};

const FormItemContext = React.createContext<FormItemContextValue | null>(null);

function FormItem({ className, ...props }: React.ComponentProps<"div">) {
    const id = React.useId();
    const contextValue = React.useMemo(() => ({ id }), [id]);

    return (
        <FormItemContext.Provider value={contextValue}>
            <div
                data-slot="form-item"
                className={cn("grid gap-2", className)}
                {...props}
            />
        </FormItemContext.Provider>
    );
}

function FormLabel({
    className,
    children,
    noEmbellishments = false,
    required,
    ...props
}: React.ComponentProps<typeof LabelPrimitive.Root> & {
    noEmbellishments?: boolean;
    required?: boolean;
}) {
    const { error, formItemId, required: fieldRequired } = useFormField();
    const isRequired = required ?? fieldRequired;

    return (
        <Label
            data-slot="form-label"
            data-error={!!error}
            className={cn("data-[error=true]:text-destructive", className)}
            htmlFor={formItemId}
            {...props}
        >
            {children}
            {!noEmbellishments && (
                <>
                    {" "}
                    {isRequired ? (
                        <span className="text-destructive">*</span>
                    ) : (
                        <span className="text-xs text-muted-foreground">
                            (optional)
                        </span>
                    )}
                </>
            )}
        </Label>
    );
}

function FormControl({ ...props }: React.ComponentProps<typeof Slot.Root>) {
    const { error, formItemId, formDescriptionId, formMessageId } =
        useFormField();

    return (
        <Slot.Root
            data-slot="form-control"
            id={formItemId}
            aria-describedby={
                !error
                    ? `${formDescriptionId}`
                    : `${formDescriptionId} ${formMessageId}`
            }
            aria-invalid={!!error}
            {...props}
        />
    );
}

function FormDescription({ className, ...props }: React.ComponentProps<"p">) {
    const { formDescriptionId } = useFormField();

    return (
        <p
            data-slot="form-description"
            id={formDescriptionId}
            className={cn("text-sm text-muted-foreground", className)}
            {...props}
        />
    );
}

function FormMessage({ className, ...props }: React.ComponentProps<"p">) {
    const { error, formMessageId } = useFormField();
    const body = error ? String(error?.message ?? "") : props.children;

    if (!body) {
        return null;
    }

    return (
        <p
            data-slot="form-message"
            id={formMessageId}
            className={cn("text-sm text-destructive", className)}
            {...props}
        >
            {body}
        </p>
    );
}

export {
    Form,
    FormControl,
    FormDescription,
    FormField,
    FormItem,
    FormLabel,
    FormMessage,
    useFormField,
};
