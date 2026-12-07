import { capitalFirstChar } from "@repo/design-system/lib/utils";
import type { PayFrequency } from "@/lib/income/types";

export { PAY_FREQUENCIES as payFrequencies };

const PAY_FREQUENCIES: Record<PayFrequency, string> = {
    w: "weekly",
    "2w": "fortnightly",
    m: "monthly",
    "2m": "every two months",
    "4w": "every four weeks",
    x2m: "twice a month",
};

export const payFrequencyLabel = (frequency: PayFrequency): string =>
    frequency === "x2m"
        ? "Twice a month"
        : frequency === "4w"
          ? "Every four weeks"
          : capitalFirstChar(PAY_FREQUENCIES[frequency]);
