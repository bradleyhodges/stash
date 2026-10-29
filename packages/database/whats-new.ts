import "server-only";

import { inTransaction, lockOwner } from "./transaction";

/** Seed new accounts once; migration-seeded existing accounts retain their legacy marker. */
export function readWhatsNewLastSeen(userId: string, runningVersion: string) {
    return inTransaction(async (sql) => {
        await lockOwner(sql, userId);
        const [existing] = await sql<{ version: string | null }[]>`
            select whats_new_last_seen_version as version
            from stash.user_preferences where "user" = ${userId}`;
        if (existing?.version !== null && existing?.version !== undefined)
            return existing.version;
        const [row] = await sql<{ version: string }[]>`
            insert into stash.user_preferences ("user", whats_new_last_seen_version)
            values (${userId}, ${runningVersion})
            on conflict ("user") do update set whats_new_last_seen_version =
                coalesce(stash.user_preferences.whats_new_last_seen_version, excluded.whats_new_last_seen_version)
            returning whats_new_last_seen_version as version`;

        return row.version;
    });
}

/** Persist only the authenticated account's dismissal without replacing its other preferences. */
export function saveWhatsNewLastSeen(userId: string, runningVersion: string) {
    return inTransaction(async (sql) => {
        await lockOwner(sql, userId);
        await sql`insert into stash.user_preferences ("user", whats_new_last_seen_version)
            values (${userId}, ${runningVersion})
            on conflict ("user") do update set
                whats_new_last_seen_version = excluded.whats_new_last_seen_version,
                modified_at = now()`;
    });
}
