"use client";
import { useFormContext } from "react-hook-form";

import { InputField } from "@/app/components/setup/form-fields/input";
import { SetupHeading, SetupSubHeading } from "@/app/components/setup/heading";
import type { FormSchema } from "@/app/schemas/setup/form";

export function StashProStep() {
    const { control, clearErrors } = useFormContext<FormSchema>();

    return (
        <div className="flex flex-col gap-4 px-8 py-6 pb-10">
            <div className="flex flex-col px-4 pt-3 pb-6">
                <SetupHeading>Enter your Stash Pro product key</SetupHeading>
                <SetupSubHeading>
                    You can find your product key in the Stash Pro dashboard.
                    Activation follows account creation; if it needs attention,
                    you can retry from settings.
                </SetupSubHeading>
            </div>
            <InputField
                name="stashProProductKey"
                label="Stash Pro product key"
                type="password"
                autoComplete="off"
                autoCapitalize="off"
                maxLength={29}
                placeholder="XXXXX-XXXXX-XXXXX-XXXXX-XXXXX"
                control={control}
                clearErrors={clearErrors}
                required
            />
        </div>
    );
}
