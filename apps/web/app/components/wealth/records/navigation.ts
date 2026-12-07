import { RECORD_PATHS, type RecordKind } from "@repo/shared/records/links";

const COLLECTION_OVERRIDES: Partial<Record<RecordKind, string>> = {
    employment: "/income?section=employment",
    employer: "/income?section=employment",
    rental: "/income?section=rental",
    stripe: "/income?section=stripe",
    allocation: "/budget",
};

/** Returns the workspace or section that lists a record of the given kind. */
export const recordCollection = (kind: RecordKind): string =>
    COLLECTION_OVERRIDES[kind] ?? RECORD_PATHS[kind];
