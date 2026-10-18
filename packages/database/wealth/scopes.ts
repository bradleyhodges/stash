/** Every scope retains the complete portfolio and summary; only supporting collections vary. */
export const WEALTH_READ_SCOPES = [
    "all",
    "portfolio",
    "overview",
    "investments",
    "super",
    "goals",
    "history",
    "planning",
] as const;

export type WealthReadScope = (typeof WEALTH_READ_SCOPES)[number];
