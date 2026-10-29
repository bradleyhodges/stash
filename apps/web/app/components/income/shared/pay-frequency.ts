import { capitalFirstChar } from "@repo/design-system/lib/utils";

import type { PayFrequency } from "@/lib/income/types";

export const payFrequencies: Record<PayFrequency, string> = {
    w: "weekly",
    "2w": "fortnightly",
    m: "monthly",
    "2m": "every two months",
    "4w": "every four weeks",
    x2m: "twice a month",
};
export const payFrequencyLabel = (frequency: PayFrequency) =>
    frequency === "x2m"
        ? "Twice a month"
        : frequency === "4w"
          ? "Every four weeks"
          : capitalFirstChar(payFrequencies[frequency]);
