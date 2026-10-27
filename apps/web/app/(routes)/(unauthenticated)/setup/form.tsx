"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { FormProvider, type SubmitHandler, useForm } from "react-hook-form";
import { type FormSchema, formSchema } from "@/app/schemas/setup/form";

export const SetupForm = ({ children }: { children: React.ReactNode }) => {
    const form = useForm({
        resolver: zodResolver(formSchema),
        defaultValues: {
            currency: "AUD",
            timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
            holidaysCountry: "AU",
        },
    });

    const onSubmit: SubmitHandler<FormSchema> = (data) => {
        console.log(data);
    };

    return (
        <FormProvider {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)}>{children}</form>
        </FormProvider>
    );
};
