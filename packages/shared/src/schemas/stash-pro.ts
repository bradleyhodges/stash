import { z } from "zod";

export const STASH_PRO_PRODUCT_KEY_SCHEMA = z
    .string()
    .min(29)
    .toUpperCase()
    .regex(/^[A-Z0-9]{5}-[A-Z0-9]{5}-[A-Z0-9]{5}-[A-Z0-9]{5}-[A-Z0-9]{5}$/, {
        message:
            "Stash Pro product key is not correct (expected XXXXX-XXXXX-XXXXX-XXXXX-XXXXX)",
    });

export type StashProProductKey = z.infer<typeof STASH_PRO_PRODUCT_KEY_SCHEMA>;
