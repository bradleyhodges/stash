import "server-only";

import { transactionClient } from "@repo/database/transaction";
import type { JWT, JWTDecodeParams, JWTEncodeParams } from "next-auth/jwt";

import { authenticatedUserId } from "./identity";
import { decodeSessionToken, encodeSessionToken } from "./session-token";

export type ReadRestoreEpoch = () => Promise<string | null>;
const epochPattern =
    /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;

/** A marker lookup failure must never be interpreted as an instance with no restore. */
export class RestoreEpochUnavailableError extends Error {
    constructor() {
        super("Authentication is temporarily unavailable");
        this.name = "RestoreEpochUnavailableError";
    }
}

/** Runtime-role access reveals a random auth generation, never the owner-only operation UUID. */
const readRestoreEpoch: ReadRestoreEpoch = async () => {
    const rows = await transactionClient()<{ epoch: string | null }[]>`
        select stash.auth_restore_epoch() as epoch`;
    if (rows.length !== 1) throw new RestoreEpochUnavailableError();
    return rows[0].epoch;
};

interface JwtContext {
    token: JWT;
    user?: { id: string; stashSessionOnly?: boolean };
    account?: { type: string; provider: string } | null;
    trigger?: "signIn" | "signUp" | "update";
    session?: unknown;
}

/**
 * Use the same validator in NextAuth, its proxy middleware and direct core authentication.
 * No cross-request cache is allowed: stale no-restore state would permit an old cookie to refresh.
 * The epoch is an immutable generation, independent from changing JWT iat values and wall clocks.
 */
export const createRestoreEpochAuth = (
    read: ReadRestoreEpoch = readRestoreEpoch,
): {
    decode(params: JWTDecodeParams): Promise<JWT | null>;
    encode(params: JWTEncodeParams): string;
    jwt(context: JwtContext): Promise<JWT>;
} => {
    const current = async (): Promise<string | null> => {
        try {
            const epoch = await read();
            if (
                epoch !== null &&
                (typeof epoch !== "string" || !epochPattern.test(epoch))
            )
                throw new RestoreEpochUnavailableError();
            return epoch;
        } catch {
            throw new RestoreEpochUnavailableError();
        }
    };
    return {
        encode: encodeSessionToken,
        async decode(params) {
            let token: JWT | null;
            try {
                token = await decodeSessionToken(params);
            } catch {
                return null;
            }
            if (!token) return null;
            const epoch = await current();
            return epoch === null || token.stashRestoreEpoch === epoch
                ? token
                : null;
        },
        async jwt({ token, user, account, trigger }) {
            // NextAuth supplies these values only after Credentials.authorize succeeds. Client update data is ignored.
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
