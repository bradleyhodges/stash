"use client";

import type { ComponentProps } from "react";

import {
    AppFormProvider,
    type FormValidation,
    focusFormError,
    useAppForm,
} from "./form-state";

/** Page forms share the dialog's immediate validation without changing their layout. */
export function ValidatedForm({
    onSubmit,
    validate,
    children,
    ...props
}: Omit<ComponentProps<"form">, "onSubmit"> & {
    onSubmit: (data: FormData) => unknown | Promise<unknown>;
    validate?: FormValidation;
}) {
    const form = useAppForm(validate);

    return (
        <AppFormProvider form={form}>
            <form
                {...props}
                noValidate
                onSubmit={(event) => {
                    // A form rendered in a portal can submit through the same React tree.
                    if (
                        event.target !== event.currentTarget ||
                        event.defaultPrevented
                    )
                        return;
                    const node = event.currentTarget;
                    void form.methods.handleSubmit(
                        () => onSubmit(new FormData(node)),
                        () => focusFormError(form),
                    )(event);
                }}
            >
                {children}
            </form>
        </AppFormProvider>
    );
}
