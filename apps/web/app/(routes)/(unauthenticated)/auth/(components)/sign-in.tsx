"use client";

import { signIn } from "@repo/auth/client";
import { signInSchema } from "@repo/auth/schema";
import { Button } from "@repo/design-system/components/ui/button";
import {
    Card,
    CardContent,
    CardDescription,
    CardHeader,
    CardTitle,
} from "@repo/design-system/components/ui/card";
import {
    Field,
    FieldGroup,
    FieldLabel,
} from "@repo/design-system/components/ui/field";
import { Input } from "@repo/design-system/components/ui/input";
import { font } from "@repo/design-system/fonts";
import { cn } from "cn";
import { ZodError } from "zod";

export const LoginForm = ({
    className,
    callbackUrl,
    ...props
}: React.ComponentProps<"div"> & {
    callbackUrl: string;
}) => {
    const credentialsAction = (formData: FormData) => {
        const username = formData.get("username");
        const password = formData.get("password");

        try {
            const credentials = signInSchema.parse({ username, password });
            void signIn("credentials", {
                username: credentials.username,
                password: credentials.password,
                callbackUrl,
            });
        } catch (error) {
            if (error instanceof ZodError) {
                console.error(error.format());
                return;
            }
            throw error;
        }
    };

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
                    <form action={credentialsAction}>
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
                                    name="username"
                                    type="text"
                                    placeholder="jsmith"
                                    required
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
                                    name="password"
                                    type="password"
                                    required
                                />
                            </Field>

                            <Field>
                                <Button type="submit">Login</Button>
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
