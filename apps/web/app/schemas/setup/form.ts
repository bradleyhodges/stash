import { validHolidayLocation } from "@repo/database/instance-config/location";
import { setupInputSchema } from "@repo/setup/schema";
import { z } from "zod";

const credential = z.string().trim().max(8192);
const password = setupInputSchema.shape.password;
const passwordFields = z.object({ password, confirmPassword: password });
export const manualServicesSchema = z.object({
    coinmarketcapApiKey: credential,
    goldapiApiKey: credential,
    openaiApiKey: credential,
});

/** Form values remain transient; passwords are deliberately never trimmed. */
export const formSchema = z
    .object({
        ...setupInputSchema.shape,
        password,
        confirmPassword: password,
        acceptFinancialAdvice: z
            .boolean()
            .refine(Boolean, "You must read and accept the terms to continue"),
        yearOfBirth: z
            .string()
            .refine(
                (value) =>
                    setupInputSchema.shape.yearOfBirth.safeParse(Number(value))
                        .success,
                "Select a valid year of birth; you must be at least 18",
            ),
        holidaysState: z.string().max(100),
        redbarkApiKey: credential,
        manualServices: manualServicesSchema,
        stashProProductKey: z.string().trim(),
    })
    .refine((value) => value.password === value.confirmPassword, {
        path: ["confirmPassword"],
        message: "The passwords you entered do not match",
        when: ({ value }) => passwordFields.safeParse(value).success,
    })
    .refine(
        (value) =>
            validHolidayLocation(value.holidaysCountry, value.holidaysState),
        {
            path: ["holidaysState"],
            message: "Select a valid country and state or region",
            when: ({ value }) =>
                z
                    .object({
                        holidaysCountry: z.string(),
                        holidaysState: z.string(),
                    })
                    .safeParse(value).success,
        },
    )
    .refine(
        (value) =>
            value.servicesMode !== "stash-pro" ||
            (value.stashProProductKey !== "" &&
                setupInputSchema.shape.stashProProductKey.safeParse(
                    value.stashProProductKey,
                ).success),
        {
            path: ["stashProProductKey"],
            message: "Enter a valid Stash Pro product key",
            when: ({ value }) =>
                z
                    .object({
                        servicesMode: z.string(),
                        stashProProductKey: z.string(),
                    })
                    .safeParse(value).success,
        },
    );

export type FormSchema = z.infer<typeof formSchema>;

/** Only the chosen service branch is sent to the strict server contract. */
export function setupPayload(values: FormSchema) {
    const { confirmPassword: _confirmation, ...input } = values;

    return setupInputSchema.parse({
        ...input,
        yearOfBirth: Number(input.yearOfBirth),
        stashProProductKey:
            input.servicesMode === "stash-pro" ? input.stashProProductKey : "",
        manualServices:
            input.servicesMode === "manual" ? input.manualServices : {},
    });
}
