"use client";
import { useFormContext } from "react-hook-form";

import { SetupHeading, SetupSubHeading } from "@/app/components/setup/heading";
import type { FormSchema } from "@/app/schemas/setup/form";

export function DatabaseStep() {
    const { getValues } = useFormContext<FormSchema>();

    return (
        <div className="flex flex-col gap-4 px-8 py-6 pb-10">
            <div className="flex flex-col px-4 pt-3 pb-6">
                <SetupHeading>Ready to set up Stash</SetupHeading>
                <SetupSubHeading>
                    Create your administrator account and save your instance
                    settings. Your Redbark connection will be checked again
                    before anything is saved.
                </SetupSubHeading>
            </div>
            <p className="text-sm text-gray-500">
                Administrator: {getValues("username")} · {getValues("email")}
            </p>
            <p className="text-sm text-gray-500">
                {getValues("servicesMode") === "stash-pro"
                    ? "Stash Pro activation will follow account creation."
                    : "You can update provider services later in settings."}
            </p>
        </div>
    );
}
