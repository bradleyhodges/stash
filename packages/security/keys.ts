import { createEnv } from "@t3-oss/env-nextjs";
import { z } from "zod/v4";

const SERVER_ENV_SCHEMA = {
    SECRET_ARCJET_APIKEY: z.string().startsWith("ajkey_").optional(),
};

/**
 * Reads the optional server-side credential that enables Arcjet request protection.
 *
 * @returns The validated environment values for Arcjet.
 *
 * @throws {Error} If the configured credential does not have the Arcjet key prefix.
 */
export const keys = (): ReturnType<
    typeof createEnv<typeof SERVER_ENV_SCHEMA>
> =>
    createEnv({
        server: SERVER_ENV_SCHEMA,
        runtimeEnv: {
            SECRET_ARCJET_APIKEY: process.env.SECRET_ARCJET_APIKEY,
        },
    });
