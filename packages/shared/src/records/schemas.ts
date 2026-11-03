import { z } from "zod/v4";

import { fromPublicId } from "./identifiers";
import { RECORD_PATHS, recordHref, recordResourceKind } from "./links";

export const recordHrefSchema = z
    .string()
    .startsWith("/")
    .refine((href) => !href.startsWith("//") && !href.includes("\\"));
export const recordLinkSchema = z
    .object({
        type: z.enum(
            Object.keys(RECORD_PATHS) as [
                keyof typeof RECORD_PATHS,
                ...(keyof typeof RECORD_PATHS)[],
            ],
        ),
        id: z.string().min(1),
        href: recordHrefSchema,
    })
    .refine((link) => {
        try {
            fromPublicId(recordResourceKind(link.type), link.id);

            return link.href === recordHref(link.type, link.id);
        } catch {
            return false;
        }
    }, "Record link must match its type and ID");
