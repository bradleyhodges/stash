/**
 * The tab strip, in the order it is rendered.
 *
 * Order is load bearing: it is what lets a tab change animate in the direction
 * the user travelled rather than always the same way. Both the navigation and
 * the panel transition read the strip from here so the two cannot drift.
 */
export const TAB_ORDER = [
    "overview",
    "accounts",
    "assets",
    "provisioning",
] as const;

export type TabValue = (typeof TAB_ORDER)[number];

export const DEFAULT_TAB: TabValue = "overview";

export const isTabValue = (value: string): value is TabValue =>
    (TAB_ORDER as readonly string[]).includes(value);

/** Position of a tab in the strip. */
export const indexOfTab = (value: TabValue): number => TAB_ORDER.indexOf(value);
