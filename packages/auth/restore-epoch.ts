import "server-only";

import { transactionClient } from "@repo/database/transaction";
import type { JWT, JWTDecodeParams, JWTEncodeParams } from "next-auth/jwt";
import { authenticatedUserId } from "./identity";
import { decodeSessionToken, encodeSessionToken } from "./session-token";

const RESTORE_EPOCH_PATTERN =
    /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;

export type ReadRestoreEpoch = () => Promise<string | null>;

/** A marker lookup failure must never be interpreted as an instance with no restore. */
export class RestoreEpochUnavailableError extends Error {
    constructor() {
        super("Authentication is temporarily unavailable");
        this.name = "RestoreEpochUnavailableError";
    }
}

interface JwtContext {
    token: JWT;
    user?: { id: string; stashSessionOnly?: boolean };
    account?: { type: string; provider: string } | null;
    trigger?: "signIn" | "signUp" | "update";
    session?: unknown;
}

/**
 * Use the same validator in NextAuth, its proxy middleware and direct core authentication.
 *
 * @param read - A fresh reader of the database's current authentication generation.
 *
 * @returns Session token operations and the NextAuth JWT callback.
 *
 * @remarks Read the epoch for each decoded session so a pre-restore cookie cannot refresh
 * after the database rolls to a new immutable generation.
 */
export const createRestoreEpochAuth = (
    read: ReadRestoreEpoch = readRestoreEpoch,
): {
    decode(params: JWTDecodeParams): Promise<JWT | null>;
    encode(params: JWTEncodeParams): string;
    jwt(context: JwtContext): Promise<JWT>;
} => {
    /** Read and validate the configured epoch, failing closed on unavailable state. */
    const current = async (): Promise<string | null> => {
        try {
            const epoch = await read();
            if (
                epoch !== null &&
                (typeof epoch !== "string" ||
                    !RESTORE_EPOCH_PATTERN.test(epoch))
            )
                throw new RestoreEpochUnavailableError();

            return epoch;
        } catch {
            throw new RestoreEpochUnavailableError();
        }
    };

    return {
        encode: encodeSessionToken,
        decode: async (params: JWTDecodeParams): Promise<JWT | null> => {
            // Reject invalid tokens before consulting the database
            let token: JWT | null;
            try {
                token = await decodeSessionToken(params);
            } catch {
                return null;
            }

            if (!token) return null;

            // Require a matching generation after any database restore
            const epoch = await current();
            return epoch === null || token.stashRestoreEpoch === epoch
                ? token
                : null;
        },
        jwt: async ({
            token,
            user,
            account,
            trigger,
        }: JwtContext): Promise<JWT> => {
            // Stamp the generation only after NextAuth authenticates credentials
            if (
                trigger === "signIn" &&
                user &&
                account?.type === "credentials" &&
                account.provider === "credentials"
            ) {
                const actor = authenticatedUserId(user.id);
                if (!actor) throw new RestoreEpochUnavailableError();

                return {
                    ...token,
                    sub: actor,
                    stashRestoreEpoch: await current(),
                    ...(user.stashSessionOnly === true
                        ? { stashSessionOnly: true }
                        : {}),
                };
            }

            return token;
        },
    };
};

/**
 * Read the generation visible to the database runtime role.
 *
 * @returns The random generation or null before the instance's first restore.
 *
 * @throws {RestoreEpochUnavailableError} If the database omits the expected result.
 */
const readRestoreEpoch: ReadRestoreEpoch = async (): Promise<string | null> => {
    const rows = await transactionClient()<{ epoch: string | null }[]>`
        select stash.auth_restore_epoch() as epoch`;
    if (rows.length !== 1) throw new RestoreEpochUnavailableError();

    return rows[0].epoch;
};
