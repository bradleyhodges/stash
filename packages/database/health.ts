import "server-only";

import { timingSafeEqual } from "node:crypto";

import { getDatabase } from "./drizzle/client";
import { queryOne, sql } from "./drizzle/query";

/** A healthy empty installation requires schema access, not an existing user. */
export async function databaseReady() {
    await queryOne(
        getDatabase(),
        sql`select id from stash."user" limit 1`,
        AbortSignal.timeout(5000),
    );
}

/** Verify the configured readiness credential from a bearer header. */
export const healthAuthorized = (
    request: Request,
    secret: string | undefined,
): boolean => {
    if (!secret) return false;
    const authorization = request.headers.get("authorization");
    const supplied = authorization?.match(/^Bearer (.+)$/i)?.[1];
    if (!supplied) return false;

    const actual = Buffer.from(supplied);
    const expected = Buffer.from(secret);

    return (
        actual.length === expected.length && timingSafeEqual(actual, expected)
    );
};
