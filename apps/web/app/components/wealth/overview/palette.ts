import type { OwnKey } from "@/lib/wealth/overview";

/**
 * Categorical fills for what is owned, in display order.
 *
 * The order is fixed so that a category keeps its colour whether or not its
 * neighbours are present. Both sets were checked for lightness, chroma,
 * colour-vision-deficiency separation and surface contrast against the white
 * and dark panel surfaces; the legend beside the bar carries every value, so
 * no reading depends on colour alone.
 */
export const OWN_FILLS: Record<OwnKey, string> = {
    cash: "bg-[#114df7] dark:bg-[#4d7cff]",
    investments: "bg-[#eb6834] dark:bg-[#d95926]",
    super: "bg-[#1baf7a] dark:bg-[#199e70]",
    property: "bg-[#eda100] dark:bg-[#c98500]",
    vehicles: "bg-[#e87ba4] dark:bg-[#d55181]",
    other: "bg-[#6250d6] dark:bg-[#9085e9]",
};

/** A single neutral for debt, so owing never borrows a category's colour. */
export const OWE_FILL = "bg-neutral-400 dark:bg-neutral-500";

/**
 * Chart series colours as CSS custom properties, declared on the chart wrapper.
 *
 * The emphasis series uses the brand blue; the comparison series is a recessive
 * neutral so the current period always reads first.
 */
export const SERIES_VARIABLES =
    "[--series-accent:#114df7] [--series-muted:#a3a3a3] dark:[--series-accent:#6b93ff] dark:[--series-muted:#737373]";
