import { z } from "zod";

export const REDBARK_API_KEY_WITH_PREFIX_SCHEMA = z
    .string({
        message: "Redbark API key is required",
    })
    .trim()
    .min(73, { message: "Redbark API key must be at least 73 characters long" })
    .startsWith("rbk_live_", {
        message: "Redbark API key must start with 'rbk_live_'",
    })
    .regex(/^[a-zA-Z0-9_]+$/, {
        message:
            "Redbark API key must contain only alphanumeric characters and underscores",
    });

export const REDBARK_API_KEY_NO_PREFIX_SCHEMA = z
    .string({
        message: "Redbark API key is required",
    })
    .trim()
    .min(64, { message: "Redbark API key must be at least 73 characters long" })
    .regex(/^[a-zA-Z0-9]+$/, {
        message:
            "Redbark API key must contain only alphanumeric characters and underscores",
    });

export const REDBARK_API_KEY_SCHEMA = z.union([
    REDBARK_API_KEY_NO_PREFIX_SCHEMA,
    REDBARK_API_KEY_WITH_PREFIX_SCHEMA,
]);
