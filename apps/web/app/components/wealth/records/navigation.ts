import { RECORD_PATHS, type RecordKind } from "@repo/database/records/links";

export function recordCollection(kind: RecordKind): string {
    switch (kind) {
        case "employment":
        case "employer":
            return "/income?section=employment";
        case "rental":
            return "/income?section=rental";
        case "stripe":
            return "/income?section=stripe";
        case "allocation":
            return "/budget";
        default:
            return RECORD_PATHS[kind];
    }
}
