import process from "node:process";
import { createEnv } from "@t3-oss/env-nextjs";
import { z } from "zod/v4";

const SERVER_ENV_SCHEMA = {
    RESEND_FROM: z.string().min(1).email(),
    RESEND_TOKEN: z.string().min(1).startsWith("re_"),
};

type EmailEnvironment = ReturnType<typeof createEnv<typeof SERVER_ENV_SCHEMA>>;

/** Validates the sender address and Resend token in the server environment. */
export const keys = (): EmailEnvironment =>
    createEnv({
        server: SERVER_ENV_SCHEMA,
        runtimeEnv: {
            RESEND_FROM: process.env.RESEND_FROM,
            RESEND_TOKEN: process.env.RESEND_TOKEN,
        },
    });
