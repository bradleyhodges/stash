"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { type ReactNode, useEffect } from "react";
import { FormProvider, useForm } from "react-hook-form";

import { SetupAccessGate } from "@/app/components/setup/access-gate";
import { SetupContext } from "@/app/components/setup/context";
import { SETUP_STEPS } from "@/app/components/setup/step-config";
import { type FormSchema, formSchema } from "@/app/schemas/setup/form";
import { useSetupStore } from "@/app/state/setup";
import type { OpenSetupStatus } from "@/lib/setup/client";
import { useSetupProvision } from "@/lib/setup/use-provision";

export function SetupForm({ children }: { children: ReactNode }) {
    return (
        <SetupAccessGate mode="setup">
            {(status) => (
                <ReadySetupForm status={status}>{children}</ReadySetupForm>
            )}
        </SetupAccessGate>
    );
}
function ReadySetupForm({
    children,
    status,
}: {
    children: ReactNode;
    status: OpenSetupStatus;
}) {
    const form = useForm<FormSchema>({
        resolver: zodResolver(formSchema),
        defaultValues: {
            ...status.defaults,
            name: "",
            username: "",
            email: "",
            password: "",
            confirmPassword: "",
            yearOfBirth: "",
            acceptFinancialAdvice: false,
            redbarkApiKey: "",
            servicesMode: "manual",
            stashProProductKey: "",
            manualServices: {
                coinmarketcapApiKey: "",
                goldapiApiKey: "",
                openaiApiKey: "",
            },
        },
    });
    const setup = useSetupProvision(status, form);
    useEffect(() => {
        const reset = () =>
            useSetupStore.setState({
                currentStep: 1,
                previousStep: null,
                hideFooter: true,
                hideStepper: true,
                hasReadFinancialAdvice: false,
                nextButtonDisabled: false,
                validationAttempt: 0,
                transitionDirection: "forward",
            });
        reset();

        return reset;
    }, []);

    return (
        <SetupContext value={setup}>
            <FormProvider {...form}>
                <form
                    noValidate
                    onSubmit={form.handleSubmit(
                        async (values) => {
                            if (useSetupStore.getState().currentStep === 7)
                                await setup.submit(values);
                        },
                        (errors) => {
                            if (useSetupStore.getState().currentStep !== 7)
                                return;
                            const invalid = SETUP_STEPS.find((step) =>
                                step.fields.some(
                                    (field) => field.split(".")[0] in errors,
                                ),
                            );
                            if (invalid)
                                useSetupStore.setState({
                                    currentStep: invalid.position,
                                    transitionDirection: "back",
                                });
                        },
                    )}
                >
                    {children}
                    {setup.phase === "editing" && setup.message && (
                        <p
                            role="alert"
                            className="px-8 pb-6 text-sm text-red-700"
                        >
                            {setup.message}
                        </p>
                    )}
                </form>
            </FormProvider>
        </SetupContext>
    );
}
