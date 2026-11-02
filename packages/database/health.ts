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

export function healthAuthorized(request: Request, secret: string | undefined) {
    if (!secret) return false;
    const supplied =
        request.headers.get("authorization")?.replace(/^Bearer /, "") ??
        new URL(request.url).searchParams.get("authKey");
    if (!supplied) return false;
    const actual = Buffer.from(supplied);
    const expected = Buffer.from(secret);

    return (
        actual.length === expected.length && timingSafeEqual(actual, expected)
    );
}
