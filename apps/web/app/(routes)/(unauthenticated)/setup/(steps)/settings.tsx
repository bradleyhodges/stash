"use client";

import { holidayRegions } from "@repo/database/instance-config/location";
import setupCountries from "@repo/database/instance-config/setup-countries.json";
import { CommandItem } from "@repo/design-system/components/command";
import {
    SelectItem,
    SelectSeparator,
} from "@repo/design-system/components/select";
import {
    Tooltip,
    TooltipContent,
    TooltipTrigger,
} from "@repo/design-system/components/tooltip";
import { SUPPORTED_CURRENCIES, TIMEZONES } from "@repo/shared/constants";
import { IconCheck } from "@tabler/icons-react";
import { type ReactElement, useMemo } from "react";
import {
    type Control,
    type UseFormClearErrors,
    useFormContext,
} from "react-hook-form";

import {
    SearchableSelectField,
    SelectField,
} from "@/app/components/setup/form-fields/select";
import { SetupHeading, SetupSubHeading } from "@/app/components/setup/heading";
import type { FormSchema } from "@/app/schemas/setup/form";
import Link from "@/lib/link";

const DEFAULT_COUNTRIES = ["AU"];
const ALLOWED_CURRENCIES = SUPPORTED_CURRENCIES.map((currency) => ({
    value: currency.code,
    label: currency.name,
}));

/**
 * Renders local preferences with the same country labels and region identifiers
 * that setup uses to validate and save the user's choices.
 *
 * @returns The setup form fields for personal and regional preferences.
 */
export const SettingsStep = (): ReactElement => {
    const { watch, control, clearErrors, setValue } =
        useFormContext<FormSchema>();

    const holidaysCountry = watch("holidaysCountry");

    const birthYears = useMemo(() => {
        const year = new Date().getFullYear() - 18;

        return Array.from({ length: 100 }, (_, index) => ({
            value: (year - index).toString(),
            label: (year - index).toString(),
        }));
    }, []);

    const countries = useMemo(() => {
        // Keep the default first and sort the generated labels in the reader's locale
        const australia = { value: "AU", label: "Australia" };
        const otherCountries = Object.entries(setupCountries)
            .filter(([code]) => !DEFAULT_COUNTRIES.includes(code))
            .map(([code, name]) => ({
                value: code,
                label: name,
            }))
            .sort((a, b) => a.label.localeCompare(b.label));

        return [australia, ...otherCountries];
    }, []);

    const states = useMemo(() => {
        if (!holidaysCountry) return [];

        return holidayRegions(holidaysCountry).map((region) => ({
            value: region.code,
            label: region.name,
        }));
    }, [holidaysCountry]);

    return (
        <div className="flex flex-col gap-4 px-8 py-6 pb-10">
            <div className="flex flex-col px-4 pt-3 pb-6">
                <SetupHeading>Tell us about yourself</SetupHeading>

                <SetupSubHeading>
                    Stash will use this information to power advanced features
                    and make personalised taxation, savings, and investment
                    recommendations.
                </SetupSubHeading>
            </div>

            <div className="flex flex-col gap-4">
                <CurrencyField control={control} clearErrors={clearErrors} />

                <SelectField
                    label="Year of birth"
                    control={control}
                    name="yearOfBirth"
                    items={birthYears}
                    clearErrors={clearErrors}
                    helpLabel="Why do we need this?"
                    help={
                        <>
                            This is used to calculate your{" "}
                            <Tooltip>
                                <TooltipTrigger
                                    render={
                                        <abbr
                                            aria-label="Financial Independence, Retire Early (FIRE)"
                                            className="cursor-help underline decoration-dotted"
                                        >
                                            FIRE
                                        </abbr>
                                    }
                                />

                                <TooltipContent>
                                    <p>Financial Independence, Retire Early</p>
                                </TooltipContent>
                            </Tooltip>{" "}
                            age, assess tax and Medicare obligations, and
                            determine your superannuation contributions.{" "}
                            <Link href="https://docs.usestash.net/setup#year-of-birth">
                                Learn more
                            </Link>
                        </>
                    }
                />

                <SearchableSelectField
                    label="Timezone"
                    control={control}
                    name="timezone"
                    items={TIMEZONES.map((timezone) => ({
                        value: timezone.code,
                        label: timezone.name.iana,
                    }))}
                    clearErrors={clearErrors}
                >
                    {(selectTimezone) =>
                        TIMEZONES.map((timezone) => (
                            <CommandItem
                                key={timezone.code}
                                value={timezone.code}
                                onSelect={selectTimezone}
                                className="relative flex min-h-6 w-full cursor-pointer items-center gap-2 rounded-sm px-3 py-1.5 text-base font-medium outline-hidden transition-colors select-none focus:bg-accent focus:text-accent-foreground not-data-[variant=destructive]:focus:**:text-accent-foreground data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 *:[span]:last:flex *:[span]:last:items-center *:[span]:last:gap-2"
                            >
                                <div className="flex w-full flex-1 shrink-0 items-center justify-between gap-2 whitespace-nowrap">
                                    <span className="flex flex-row items-center gap-3">
                                        <span className="w-10.75 text-sm leading-none text-muted-foreground">
                                            {timezone.offset.long}
                                        </span>

                                        <span>{timezone.name.iana}</span>
                                    </span>

                                    {timezone.code === watch("timezone") && (
                                        <IconCheck
                                            stroke={2}
                                            className="size-4 shrink-0 grow-0 self-end text-primary"
                                            size={16}
                                        />
                                    )}
                                </div>
                            </CommandItem>
                        ))
                    }
                </SearchableSelectField>

                <div className="flex w-full flex-col gap-4 md:grid md:grid-cols-2">
                    <HolidaysCountryField
                        control={control}
                        countries={countries}
                        clearErrors={clearErrors}
                        onChange={() =>
                            setValue("holidaysState", "", {
                                shouldValidate: false,
                            })
                        }
                    />

                    <SelectField
                        label="State"
                        control={control}
                        name="holidaysState"
                        disabled={!holidaysCountry || states.length === 0}
                        optional
                        placeholder={
                            states.length
                                ? "Select an option"
                                : "Not applicable"
                        }
                        items={states}
                        clearErrors={clearErrors}
                    />
                </div>
            </div>
        </div>
    );
};

const CurrencyField = ({
    control,
    clearErrors,
}: {
    control: Control<FormSchema>;
    clearErrors: UseFormClearErrors<FormSchema>;
}) => {
    return (
        <SelectField
            clearErrors={clearErrors}
            label="Currency"
            control={control}
            name="currency"
            renderValue={(value, label) => (
                <div className="flex flex-row items-center gap-2.5">
                    <span className="w-7 opacity-60">{value}</span>
                    <span>{label}</span>
                </div>
            )}
            items={ALLOWED_CURRENCIES}
        >
            {ALLOWED_CURRENCIES.map((currency) => (
                <SelectItem
                    key={currency.value}
                    value={currency.value}
                    label={currency.label}
                    className="flex! flex-row items-center gap-2.5!"
                >
                    <span className="w-7 opacity-60">{currency.value}</span>
                    <span>{currency.label}</span>
                </SelectItem>
            ))}
        </SelectField>
    );
};

const HolidaysCountryField = ({
    control,
    countries,
    clearErrors,
    onChange,
}: {
    control: Control<FormSchema>;
    countries: { value: string; label: string }[];
    clearErrors: UseFormClearErrors<FormSchema>;
    onChange: () => void;
}) => {
    return (
        <SelectField
            clearErrors={clearErrors}
            label="Country of residence"
            control={control}
            name="holidaysCountry"
            onChangeValue={onChange}
            position="popper"
            items={countries}
            help="Choose the country that you reside in for the majority of the year. We use your country and state to track public holidays, calculate tax strategies, and other forecasting features."
        >
            {countries.slice(0, 1).map((item) => (
                <SelectItem
                    key={item.value}
                    value={item.value}
                    label={item.label}
                >
                    {item.label}
                </SelectItem>
            ))}

            <SelectSeparator />

            {countries.slice(1).map((item) => (
                <SelectItem
                    key={item.value}
                    value={item.value}
                    label={item.label}
                >
                    {item.label}
                </SelectItem>
            ))}
        </SelectField>
    );
};
