"use client";

import { useFormContext } from "react-hook-form";

import { InputField } from "@/app/components/setup/form-fields/input";
import { PasswordField } from "@/app/components/setup/form-fields/password-field";
import { SetupHeading, SetupSubHeading } from "@/app/components/setup/heading";
import type { FormSchema } from "@/app/schemas/setup/form";

export const UserStep = () => {
    const {
        control,
        clearErrors,
        formState: { errors },
        trigger,
    } = useFormContext<FormSchema>();

    return (
        <div className="flex flex-col gap-4 px-8 py-6 pb-10">
            <div className="flex flex-col px-4 pt-3 pb-6">
                <SetupHeading>Create your account</SetupHeading>

                <SetupSubHeading>
                    Let's get started by creating an administrator user.
                </SetupSubHeading>
            </div>

            <div className="flex flex-col gap-4">
                <div className="flex w-full flex-col gap-4 md:grid md:grid-cols-2">
                    <InputField
                        label="First name"
                        control={control}
                        name="name"
                        placeholder="John"
                        autoComplete="given-name"
                        data-1p-ignore={undefined}
                        data-bwignore={undefined}
                        required
                        clearErrors={clearErrors}
                        autoFocus
                    />

                    <InputField
                        label="Username"
                        control={control}
                        name="username"
                        autoCorrect="off"
                        autoCapitalize="on"
                        autoComplete="username"
                        required
                        placeholder="jsmith"
                        data-1p-ignore={undefined}
                        data-bwignore={undefined}
                        clearErrors={clearErrors}
                    />
                </div>

                <InputField
                    label="Email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    autoCapitalize="off"
                    control={control}
                    clearErrors={clearErrors}
                    required
                />

                <PasswordField
                    name="password"
                    control={control}
                    label="Password"
                    type="password"
                    autoComplete="new-password"
                    autoCapitalize="off"
                    autoCorrect="off"
                    placeholder="Enter a strong password"
                    minLength={12}
                    required
                    clearErrors={clearErrors}
                    onChange={() => {
                        if (errors.confirmPassword) {
                            trigger("confirmPassword");
                        }
                    }}
                />

                <PasswordField
                    name="confirmPassword"
                    control={control}
                    label="Confirm password"
                    type="password"
                    autoComplete="new-password"
                    autoCapitalize="off"
                    autoCorrect="off"
                    required
                    placeholder="Confirm password"
                    checkPasswordStrength={false}
                    clearErrors={clearErrors}
                />
            </div>
        </div>
    );
};
