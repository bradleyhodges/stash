"use client";

import RedbarkLogoWhite from "@repo/design-system/branding/redbark/logo@white.svg";
import Image from "next/image";
import { useFormContext } from "react-hook-form";
import { RedbarkApiKeyField } from "@/app/components/setup/form-fields/redbark-api-key";
import { SetupHeading, SetupSubHeading } from "@/app/components/setup/heading";
import { RedBarkSteps } from "@/app/components/setup/redbark-steps";
import type { FormSchema } from "@/app/schemas/setup/form";
import Link from "@/lib/link";

export const RedBarkStep = () => {
    const {
        control,
        setValue,
        clearErrors,
        setError,
        formState: { errors },
    } = useFormContext<FormSchema>();

    return (
        <div className="flex flex-col">
            <div className="p-2">
                <div className="flex h-28 flex-col items-center justify-center rounded-xl bg-[#ff5454] p-2">
                    <Image
                        src={RedbarkLogoWhite}
                        alt="Redbark Logo"
                        width={100}
                        height={100}
                        className="h-6 w-auto"
                    />
                </div>
            </div>

            <div className="flex flex-col gap-4 px-8 pt-6 pb-10">
                <div className="flex flex-col px-4 pb-6">
                    <SetupHeading>Connect your Redbark account</SetupHeading>

                    <SetupSubHeading className="mt-1 flex flex-col gap-3">
                        <span>
                            Stash uses{" "}
                            <Link href="https://redbark.com/">Redbark</Link> to
                            support near-realtime transaction and investment
                            data for over 9,900 banks in Australia, New Zealand,
                            and the United States.
                        </span>
                        <span>
                            You'll need a Redbark API key to use Stash. If
                            you're not sure how to get one, click here:
                        </span>

                        <RedBarkSteps className="mx-auto max-w-fit" />
                    </SetupSubHeading>
                </div>

                <RedbarkApiKeyField
                    label="Redbark API Key"
                    control={control}
                    clearErrors={clearErrors}
                    onSuccess={(value) => {
                        setValue("redbarkApiKey", value, {
                            shouldValidate: false,
                        });
                        clearErrors("redbarkApiKey");
                    }}
                    onClear={() => {
                        setValue("redbarkApiKey", "", {
                            shouldValidate: false,
                        });
                        clearErrors("redbarkApiKey");
                    }}
                    onInvalid={(error) => {
                        setValue("redbarkApiKey", "", {
                            shouldValidate: false,
                        });
                        setError("redbarkApiKey", { message: error as string });
                    }}
                />
            </div>
        </div>
    );
};
