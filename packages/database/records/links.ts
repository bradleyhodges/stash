export const RECORD_PATHS = {
    account: "/accounts",
    property: "/property",
    vehicle: "/vehicles",
    asset: "/assets",
    liability: "/liabilities",
    employment: "/income/employment",
    rental: "/income/rental",
    holding: "/investments",
    budget: "/budget",
    allocation: "/budget/allocations",
    goal: "/goals",
    super: "/super",
    employer: "/income/employers",
    stripe: "/income/stripe",
} as const;

export type RecordKind = keyof typeof RECORD_PATHS;
export interface RecordLink {
    type: RecordKind;
    id: string;
    href: string;
}

/** IDs stay opaque; encode delimiters while rejecting browser-normalized dot segments. */
export function recordHref(type: RecordKind, id: string): string {
    if (!id.trim() || id === "." || id === "..")
        throw new Error("Invalid financial record ID");
    return `${RECORD_PATHS[type]}/${encodeURIComponent(id)}`;
}

/** Links identify records; the destination reader still enforces ownership. */
export function recordLink(type: RecordKind, id: string): RecordLink {
    return { type, id, href: recordHref(type, id) };
}
