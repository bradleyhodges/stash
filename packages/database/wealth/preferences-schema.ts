import { z } from "zod";

export const wealthPreferencesSchema = z.strictObject({
    useHistoricalRateScenarios: z.boolean(),
});

export type WealthPreferences = z.infer<typeof wealthPreferencesSchema>;
