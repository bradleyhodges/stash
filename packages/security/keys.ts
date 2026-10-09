import { createEnv } from "@t3-oss/env-nextjs";
import { z } from "zod/v4";

export const keys = () =>
    createEnv({
        server: {
            SECRET_ARCJET_APIKEY: z.string().startsWith("ajkey_").optional(),
        },
        runtimeEnv: {
            SECRET_ARCJET_APIKEY: process.env.SECRET_ARCJET_APIKEY,
        },
    });
