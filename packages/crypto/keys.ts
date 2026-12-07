import { createEnv } from "@t3-oss/env-nextjs";
import { z } from "zod/v4";

type CryptoEnvironment = Readonly<{ STASH_ENCRYPTION_KEY: string }>;

/**
 * Loads and validates the server-side configuration for `@repo/crypto`.
 *
 * `STASH_ENCRYPTION_KEY` must contain exactly 32 random bytes encoded as 64
 * hexadecimal characters. Generate one with `openssl rand -hex 32` and store
 * it in the deployment's secret manager.
 *
 * @returns The validated crypto environment.
 *
 * @throws If the encryption key is missing or malformed.
 */
export const keys = (): CryptoEnvironment =>
    createEnv({
        server: {
            STASH_ENCRYPTION_KEY: z
                .string()
                .regex(
                    /^[\dA-Fa-f]{64}$/,
                    "Must be a 64-character hexadecimal key.",
                ),
        },
        runtimeEnv: {
            STASH_ENCRYPTION_KEY: process.env.STASH_ENCRYPTION_KEY,
        },
    });
