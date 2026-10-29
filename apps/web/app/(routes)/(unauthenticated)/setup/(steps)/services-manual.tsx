"use client";
import { useFormContext } from "react-hook-form";

import { InputField } from "@/app/components/setup/form-fields/input";
import { SetupHeading, SetupSubHeading } from "@/app/components/setup/heading";
import type { FormSchema } from "@/app/schemas/setup/form";

export function ServicesManualStep() {
    const { control, clearErrors } = useFormContext<FormSchema>();

    return (
        <div className="flex flex-col gap-4 px-8 py-6 pb-10">
            <div className="flex flex-col px-4 pt-3 pb-6">
                <SetupHeading>Set up provider services manually</SetupHeading>
                <SetupSubHeading>
                    Add the services you use. You can leave these blank and
                    configure them later in application settings.
                </SetupSubHeading>
            </div>
            <InputField
                name="manualServices.coinmarketcapApiKey"
                label="CoinMarketCap API key"
                type="password"
                autoComplete="off"
                control={control}
                clearErrors={clearErrors}
                optional
            />
            <InputField
                name="manualServices.goldapiApiKey"
                label="GoldAPI key"
                type="password"
                autoComplete="off"
                control={control}
                clearErrors={clearErrors}
                optional
            />
            <InputField
                name="manualServices.openaiApiKey"
                label="OpenAI API key"
                type="password"
                autoComplete="off"
                control={control}
                clearErrors={clearErrors}
                optional
            />
        </div>
    );
}
