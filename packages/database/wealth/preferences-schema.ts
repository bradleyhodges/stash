import { z } from "zod";

export const wealthPreferencesSchema = z
    .object({
        useHistoricalRateScenarios: z.boolean(),
    })
    .strict();

export type WealthPreferences = z.infer<typeof wealthPreferencesSchema>;
