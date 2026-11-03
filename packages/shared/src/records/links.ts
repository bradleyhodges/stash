import { type ResourceKind, toPublicId } from "./identifiers";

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
/** Stripe records use the connection identifier namespace. */
export const recordResourceKind = (kind: RecordKind): ResourceKind =>
    kind === "stripe" ? "connection" : kind;
export interface RecordLink {
    type: RecordKind;
    id: string;
    href: string;
}

/** The creation action has its own route; existing records always use public IDs. */
export const recordHref = (type: RecordKind, id: string): string => {
    return `${RECORD_PATHS[type]}/${id === "new" ? "new" : toPublicId(recordResourceKind(type), id)}`;
};

/** Links identify records; the destination reader still enforces ownership. */
export const recordLink = (type: RecordKind, id: string): RecordLink => {
    return {
        type,
        id: toPublicId(recordResourceKind(type), id),
        href: recordHref(type, id),
    };
};
