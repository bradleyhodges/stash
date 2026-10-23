"use client";

import { signIn } from "@repo/auth/client";
import { signInSchema } from "@repo/auth/schema";
import { Button } from "@repo/design-system/components/button";
import {
    Card,
    CardContent,
    CardDescription,
    CardHeader,
    CardTitle,
} from "@repo/design-system/components/card";
import {
    Field,
    FieldGroup,
    FieldLabel,
} from "@repo/design-system/components/field";
import { Input } from "@repo/design-system/components/input";
import { font } from "@repo/design-system/fonts";
import { cn } from "cn";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { FieldError } from "@/app/components/wealth/forms/form-state";

export const LoginForm = ({
    className,
    callbackUrl,
    ...props
}: React.ComponentProps<"div"> & {
    callbackUrl: string;
}) => {
    const form = useForm<{ username: string; password: string }>({
        defaultValues: { username: "", password: "" },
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
    const credentialsAction = form.handleSubmit(async (credentials) => {
        const promise = (async () => {
            const result = await signIn("credentials", {
                username: credentials.username,
                password: credentials.password,
                callbackUrl,
                redirect: false,
            });
            if (!result?.ok || result.error)
                throw new Error(
                    "Unable to sign in. Check your username and password.",
                );
            window.location.assign(result.url ?? callbackUrl);
        })();
        toast.promise(promise, {
            loading: "Signing in…",
            success: "Signed in",
            error: "Unable to sign in. Check your username and password.",
        });
        try {
            await promise;
        } catch {
            form.setError("root", {
                message: "Unable to sign in. Check your username and password.",
            });
        }
    });

    return (
        <div className={cn("flex flex-col gap-6", className)} {...props}>
            <Card>
                <CardHeader>
                    <CardTitle className={font.figtree.className}>
                        Login to your account
                    </CardTitle>
                    <CardDescription>
                        Enter your username and password below to login to your
                        account
                    </CardDescription>
                </CardHeader>

                <CardContent>
                    <form noValidate onSubmit={credentialsAction}>
                        <input
                            type="hidden"
                            name="callbackUrl"
                            value={callbackUrl}
                        />
                        <FieldGroup>
                            <Field>
                                <FieldLabel htmlFor="username">
                                    Username
                                </FieldLabel>
                                <Input
                                    id="username"
                                    {...form.register("username")}
                                    type="text"
                                    placeholder="jsmith"
                                    required
                                    aria-invalid={Boolean(
                                        form.formState.errors.username,
                                    )}
                                    aria-describedby={
                                        form.formState.errors.username
                                            ? "username-error"
                                            : undefined
                                    }
                                    autoComplete="username"
                                    autoCorrect="off"
                                />
                                <FieldError
                                    id="username-error"
                                    message={
                                        form.formState.errors.username?.message
                                    }
                                />
                            </Field>

                            <Field>
                                <div className="flex items-center">
                                    <FieldLabel htmlFor="password">
                                        Password
                                    </FieldLabel>
                                    {/* <a
                                        href="#"
                                        className="ml-auto inline-block text-sm underline-offset-4 hover:underline"
                                    >
                                        Forgot your password?
                                    </a> */}
                                </div>

                                <Input
                                    id="password"
                                    {...form.register("password")}
                                    type="password"
                                    required
                                    aria-invalid={Boolean(
                                        form.formState.errors.password,
                                    )}
                                    aria-describedby={
                                        form.formState.errors.password
                                            ? "password-error"
                                            : undefined
                                    }
                                    autoComplete="current-password"
                                    autoCorrect="off"
                                />
                                <FieldError
                                    id="password-error"
                                    message={
                                        form.formState.errors.password?.message
                                    }
                                />
                            </Field>

                            <Field>
                                <FieldError
                                    id="login-error"
                                    message={
                                        form.formState.errors.root?.message
                                    }
                                />
                                <Button
                                    type="submit"
                                    disabled={form.formState.isSubmitting}
                                >
                                    {form.formState.isSubmitting
                                        ? "Signing in…"
                                        : "Login"}
                                </Button>
                                {/* <FieldDescription className="text-center">
                                    Don&apos;t have an account?{" "}
                                    <a href="#">Sign up</a>
                                </FieldDescription> */}
                            </Field>
                        </FieldGroup>
                    </form>
                </CardContent>
            </Card>
        </div>
    );
};
