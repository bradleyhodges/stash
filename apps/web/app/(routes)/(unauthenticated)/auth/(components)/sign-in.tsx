"use client";

import { signIn } from "@repo/auth/client";
import { signInSchema } from "@repo/auth/schema";
import { Checkbox } from "@repo/design-system/components/checkbox";
import {
    Field,
    FieldGroup,
    FieldLabel,
} from "@repo/design-system/components/field";
import { Input } from "@repo/design-system/components/input";
import { Button } from "@repo/design-system/components/kumo/components/button";
import { Label } from "@repo/design-system/components/label";
import { Spinner } from "@repo/design-system/components/spinner";
import { cn } from "cn";
import { useEffect } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import type { z } from "zod";

import { FieldError } from "@/app/components/wealth/forms/form-state";
import { InfoPopover } from "@/app/components/wealth/shared/info-popover";
import Link from "@/lib/link";

const savedUsernameKey = "savedUsername";
const unavailableMessage =
    "Unable to sign in. Check the instance logs for more details.";
const invalidCredentialsMessage =
    "Incorrect username or password. Check your credentials and try again.";
const notificationDestinations = new Set([
    "/dashboard",
    "/bills",
    "/budget",
    "/transactions",
    "/income?section=rental",
    "/settings/application?tab=pro",
    "/settings/notifications",
]);

/** Continue a same-origin notification link after credentials are accepted. */
const notificationSignInDestination = (fallback: string): string => {
    const callback = new URLSearchParams(window.location.search).get(
        "callbackUrl",
    );
    if (!callback || callback.length > 2048) return fallback;

    try {
        const target = new URL(callback, window.location.origin);
        if (
            target.origin !== window.location.origin ||
            target.username ||
            target.password
        )
            return fallback;
        const destination = `${target.pathname}${target.search}${target.hash}`;

        return notificationDestinations.has(destination)
            ? destination
            : fallback;
    } catch {
        return fallback;
    }
};

export const LoginForm = ({
    className,
    callbackUrl,
    ...props
}: React.ComponentProps<"form"> & {
    callbackUrl: string;
}) => {
    const form = useForm<z.infer<typeof signInSchema>>({
        defaultValues: {
            username: "",
            password: "",
            staySignedIn: true,
        },
        resolver: (values) => {
            const result = signInSchema.safeParse(values);

            return result.success
                ? { values: result.data, errors: {} }
                : {
                      values: {},
                      errors: Object.fromEntries(
                          result.error.issues.map((issue) => [
                              issue.path[0],
                              { type: "validate", message: issue.message },
                          ]),
                      ),
                  };
        },
    });
    const { setValue } = form;

    const credentialsAction = form.handleSubmit(async (credentials) => {
        form.clearErrors("root");
        const promise = (async () => {
            const destination = notificationSignInDestination(callbackUrl);
            const result = await signIn("credentials", {
                username: credentials.username,
                password: credentials.password,
                staySignedIn: credentials.staySignedIn,
                callbackUrl: destination,
                redirect: false,
            }).catch(() => {
                throw new Error(unavailableMessage);
            });

            if (!result?.ok || result.error) {
                const invalidCredentials =
                    result?.error === "Invalid credentials." ||
                    result?.error === "CredentialsSignin";
                throw new Error(
                    invalidCredentials
                        ? invalidCredentialsMessage
                        : unavailableMessage,
                );
            }

            try {
                if (credentials.staySignedIn)
                    localStorage.setItem(
                        savedUsernameKey,
                        credentials.username,
                    );
                else localStorage.removeItem(savedUsernameKey);
            } catch {
                // Browser storage restrictions must not interrupt an authenticated sign-in.
            }

            window.location.assign(result.url ?? destination);
        })();

        toast.promise(promise, {
            loading: "Signing in…",
            success: "Signed in",
            error: (error: unknown) =>
                error instanceof Error ? error.message : unavailableMessage,
        });

        try {
            await promise;
        } catch (error) {
            form.setError("root", {
                message:
                    error instanceof Error ? error.message : unavailableMessage,
            });
        }
    });

    useEffect(() => {
        try {
            const username = localStorage.getItem(savedUsernameKey);
            if (username) setValue("username", username);
        } catch {
            // The sign-in form remains usable when storage is restricted.
        }
    }, [setValue]);

    return (
        <form
            noValidate
            className={cn("flex flex-col gap-6", className)}
            {...props}
            onSubmit={credentialsAction}
        >
            <input type="hidden" name="callbackUrl" value={callbackUrl} />

            <FieldGroup>
                <Field className="gap-2">
                    <FieldLabel
                        htmlFor="username"
                        className="flex items-center gap-0.5 text-sm font-semibold text-[#32373d] dark:text-foreground"
                        data-slot="field-label"
                    >
                        Username
                    </FieldLabel>

                    <Input
                        id="username"
                        {...form.register("username")}
                        type="text"
                        placeholder="jsmith"
                        required
                        aria-invalid={Boolean(form.formState.errors.username)}
                        aria-describedby={
                            form.formState.errors.username
                                ? "username-error"
                                : undefined
                        }
                        autoComplete="username"
                        autoCorrect="off"
                        className="h-10 px-4 placeholder:text-gray-300/90!"
                        autoFocus
                    />
                    <FieldError
                        id="username-error"
                        className="mt-0"
                        message={form.formState.errors.username?.message}
                    />
                </Field>

                <Field className="gap-2">
                    <FieldLabel
                        htmlFor="password"
                        className="flex items-center gap-0.5 text-sm font-semibold text-[#32373d] dark:text-foreground"
                        data-slot="field-label"
                    >
                        Password
                    </FieldLabel>

                    <Input
                        id="password"
                        {...form.register("password")}
                        type="password"
                        required
                        aria-invalid={Boolean(form.formState.errors.password)}
                        aria-describedby={
                            form.formState.errors.password
                                ? "password-error"
                                : undefined
                        }
                        autoComplete="current-password"
                        autoCorrect="off"
                        placeholder="Enter your password"
                        className="h-10 px-4 placeholder:text-gray-300/90!"
                    />
                    <FieldError
                        id="password-error"
                        className="mt-0"
                        message={form.formState.errors.password?.message}
                    />
                </Field>

                <div className="flex items-center">
                    <Field orientation="horizontal" className="gap-2">
                        <Controller
                            control={form.control}
                            name="staySignedIn"
                            render={({ field }) => (
                                <Checkbox
                                    id="stay-signed-in"
                                    name={field.name}
                                    ref={field.ref}
                                    onBlur={field.onBlur}
                                    checked={field.value}
                                    onCheckedChange={field.onChange}
                                    className="size-4.5 cursor-pointer"
                                />
                            )}
                        />
                        <Label
                            htmlFor="stay-signed-in"
                            className="cursor-pointer text-gray-800"
                        >
                            Stay signed in
                            <InfoPopover title="Stay signed in">
                                Stay signed in for 30 days and remember your
                                username on this device. Only enable this if you
                                are on a trusted device.
                            </InfoPopover>
                        </Label>
                    </Field>

                    <Link
                        href="https://docs.usestash.net/forgot-password"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="ml-auto inline-block shrink-0 text-sm font-semibold underline-offset-4 hover:underline"
                    >
                        Forgot your password?
                    </Link>
                </div>

                <Field>
                    <FieldError
                        id="login-error"
                        message={form.formState.errors.root?.message}
                        className="mt-0"
                    />

                    <Button
                        type="submit"
                        variant="primary"
                        className="h-10! w-full items-center justify-center text-center"
                        disabled={form.formState.isSubmitting}
                    >
                        {form.formState.isSubmitting ? (
                            <>
                                <Spinner className="size-4 text-white" />
                                <span>Signing you in…</span>
                            </>
                        ) : (
                            "Sign in to Stash"
                        )}
                    </Button>
                </Field>
            </FieldGroup>
        </form>
    );
};
