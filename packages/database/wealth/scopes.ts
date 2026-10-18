/** Every scope retains complete financial inputs; vehicle images are loaded only by all/vehicles. */
export const WEALTH_READ_SCOPES = [
    "all",
    "portfolio",
    "vehicles",
    "overview",
    "investments",
    "super",
    "goals",
    "history",
    "planning",
] as const;

export type WealthReadScope = (typeof WEALTH_READ_SCOPES)[number];
