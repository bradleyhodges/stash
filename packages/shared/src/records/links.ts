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

export interface RecordLink {
    type: RecordKind;
    id: string;
    href: string;
}

/**
 * Builds the path for an existing record or its creation screen.
 *
 * @param type - The record kind that selects the route.
 * @param id - The record identifier, or `new` for the creation route.
 *
 * @returns The path with a public ID or the creation segment.
 */
export const recordHref = (type: RecordKind, id: string): string =>
    `${RECORD_PATHS[type]}/${id === "new" ? "new" : toPublicId(recordResourceKind(type), id)}`;

/**
 * Builds the shared link payload used to identify records across features.
 *
 * @param type - The record kind used in the link and its destination.
 * @param id - The record's stored ULID or public ID.
 *
 * @returns The public identifier and path. The destination still checks ownership.
 */
export const recordLink = (type: RecordKind, id: string): RecordLink => ({
    type,
    id: toPublicId(recordResourceKind(type), id),
    href: recordHref(type, id),
});

/** Stripe records use the connection identifier namespace. */
export const recordResourceKind = (kind: RecordKind): ResourceKind =>
    kind === "stripe" ? "connection" : kind;
