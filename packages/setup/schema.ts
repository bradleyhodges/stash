import { z } from "zod";
import { licenseKeySchema } from "./stash-pro/schema";

const OPTIONAL_CREDENTIAL_SCHEMA = z.string().trim().max(8192).default("");

/** Shared first-run input. Passwords retain spaces; secrets are never response fields. */
export const setupInputSchema = z
    .strictObject({
        name: z.string().trim().min(1).max(100),
        username: z
            .string()
            .trim()
            .toLowerCase()
            .min(4)
            .max(100)
            .regex(/^[a-z0-9._-]+$/),
        email: z.email().max(254),
        password: z.string().min(12).max(1024),
        acceptFinancialAdvice: z.literal(true),
        currency: z
            .string()
            .refine((value: string): boolean =>
                Intl.supportedValuesOf("currency").includes(value),
            ),
        timezone: z
            .string()
            .max(100)
            .refine((value: string): boolean => {
                try {
                    // Use the same time zone validation as the runtime formatter
                    new Intl.DateTimeFormat("en", { timeZone: value });

                    return true;
                } catch {
                    return false;
                }
            }),
        yearOfBirth: z
            .number()
            .int()
            .min(1900)
            .refine(
                (value: number): boolean =>
                    value <= new Date().getUTCFullYear() - 18,
            ),
        holidaysCountry: z
            .string()
            .regex(/^[A-Za-z]{2}$/u)
            .toUpperCase(),
        holidaysState: z.string().max(100).default(""),
        redbarkApiKey: OPTIONAL_CREDENTIAL_SCHEMA,
        servicesMode: z.enum(["manual", "stash-pro"]),
        manualServices: z
            .strictObject({
                coinmarketcapApiKey: OPTIONAL_CREDENTIAL_SCHEMA,
                goldapiApiKey: OPTIONAL_CREDENTIAL_SCHEMA,
                openaiApiKey: OPTIONAL_CREDENTIAL_SCHEMA,
            })
            .default({
                coinmarketcapApiKey: "",
                goldapiApiKey: "",
                openaiApiKey: "",
            }),
        stashProProductKey: z
            .union([z.literal(""), licenseKeySchema])
            .default(""),
    })
    .refine(
        // Require a product key only when setup will activate Stash Pro
        (value) =>
            value.servicesMode !== "stash-pro" || !!value.stashProProductKey,
        {
            path: ["stashProProductKey"],
            message: "Enter your Stash Pro product key",
        },
    );

export type SetupInput = z.infer<typeof setupInputSchema>;
