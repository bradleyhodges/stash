import {
    HOLIDAYS_COUNTRIES_CODES,
    SUPPORTED_CURRENCY_CODES,
    TIMEZONES,
} from "@repo/shared/constants";
import {
    REDBARK_API_KEY_SCHEMA,
    STASH_PRO_PRODUCT_KEY_SCHEMA,
} from "@repo/shared/schemas";
import holidays from "date-holidays";
import { z } from "zod";

const hd = new holidays();

const passwordSchema = z
    .string({
        message: "Please enter a password",
    })
    .trim()
    .min(8, { message: "Password must be at least 8 characters long" });

const confirmPasswordSchema = z
    .string({
        message: "You must confirm your password",
    })
    .trim()
    .min(8, { message: "The passwords you entered do not match" });

const passwordFieldsSchema = z.object({
    password: passwordSchema,
    confirmPassword: confirmPasswordSchema,
});

export const manualServicesSchema = z
    .object({
        coinmarketcapApiKey: z.string().min(1).optional(),
        goldapiApiKey: z.string().min(1).optional(),
        openaiApiKey: z.string().min(1).optional(),
    })
    .optional();

export const formSchema = z
    .object({
        name: z
            .string({
                message: "Please enter your first name",
            })
            .trim()
            .min(1, { message: "Please enter your first name" }),
        email: z.email().optional(),
        username: z
            .string({
                message: "Please enter a username",
            })
            .trim()
            .toLowerCase()
            .regex(/^[a-z0-9_.]+$/, {
                message:
                    "Your username can only contain letters, numbers, and underscores",
            })
            .min(4, {
                message: "Your username must be at least 4 characters long",
            }),
        password: passwordSchema,
        confirmPassword: confirmPasswordSchema,
        acceptDataProcessingAgreement: z
            .boolean()
            .refine((data) => data, {
                message: "You must accept the data processing agreement",
            })
            .optional(),
        acceptFinancialAdvice: z
            .boolean({
                message: "You must read and accept the terms to continue",
            })
            .refine((data) => data, {
                message: "You must read and accept the terms to continue",
            }),
        currency: z
            .enum(SUPPORTED_CURRENCY_CODES, {
                message: "You must choose a valid currency",
            })
            .default("AUD"),
        timezone: z
            .string({
                message: "Please select a timezone",
            })
            .min(1, { message: "Please select a timezone" })
            .refine(
                (data) => TIMEZONES.some((timezone) => timezone.code === data),
                {
                    message: "Please select a valid timezone",
                },
            )
            .transform(
                (data) =>
                    TIMEZONES.find((timezone) => timezone.code === data)?.code,
            ),
        yearOfBirth: z
            .string({
                message: "Please select your year of birth",
            })
            .transform((data) => Number(data))
            .refine((data) => data >= 1900, {
                message: "You must be crazy old, dude..",
            })
            .refine((data) => data <= new Date().getFullYear() - 18, {
                message: "You must be at least 18 years old to use Stash",
            }),
        redbarkApiKey: REDBARK_API_KEY_SCHEMA,
        holidaysCountry: z
            .string({
                message: "Please select a country",
            })
            .min(2)
            .refine((data) => HOLIDAYS_COUNTRIES_CODES.includes(data), {
                message: "Please select a supported country",
            }),
        holidaysState: z
            .string({
                message: "Please select a state/territory",
            })
            .min(2, { message: "Please select a state/territory" }),
        stashProProductKey: STASH_PRO_PRODUCT_KEY_SCHEMA.optional(),
        manualServices: manualServicesSchema.optional(),
        servicesMode: z
            .enum(["manual", "stash-pro"], {
                message: "Please select a service configuration mode",
            })
            .default("manual"),
    })
    .refine((data) => data.password === data.confirmPassword, {
        path: ["confirmPassword"],
        message: "The passwords you entered do not match",
        when: ({ value }) => passwordFieldsSchema.safeParse(value).success,
    })
    .refine(
        (data) =>
            data.holidaysCountry && data.holidaysState
                ? hd.getHolidays(data.holidaysCountry, data.holidaysState)
                      .length > 0
                : true,
        {
            path: ["holidaysCountry", "holidaysState"],
            message: "Please select a valid country or state",
        },
    );

export type FormSchema = z.infer<typeof formSchema>;
