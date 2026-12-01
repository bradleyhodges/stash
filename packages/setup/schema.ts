import { z } from "zod";

import { licenseKeySchema } from "./stash-pro/schema";

const optionalCredential = z.string().trim().max(8192).default("");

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
            .refine((value) =>
                Intl.supportedValuesOf("currency").includes(value),
            ),
        timezone: z
            .string()
            .max(100)
            .refine((value) => {
                try {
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
            .refine((value) => value <= new Date().getUTCFullYear() - 18),
        holidaysCountry: z
            .string()
            .regex(/^[A-Za-z]{2}$/u)
            .toUpperCase(),
        holidaysState: z.string().max(100).default(""),
        redbarkApiKey: optionalCredential,
        servicesMode: z.enum(["manual", "stash-pro"]),
        manualServices: z
            .strictObject({
                coinmarketcapApiKey: optionalCredential,
                goldapiApiKey: optionalCredential,
                openaiApiKey: optionalCredential,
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
        (value) =>
            value.servicesMode !== "stash-pro" || !!value.stashProProductKey,
        {
            path: ["stashProProductKey"],
            message: "Enter your Stash Pro product key",
        },
    );

export type SetupInput = z.infer<typeof setupInputSchema>;
