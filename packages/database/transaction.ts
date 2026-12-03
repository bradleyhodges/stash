import "server-only";

import postgres from "postgres";

import { connectionSettings } from "./connection-settings";
import { DomainError } from "./query";
import type { Database } from "./types/supabase";

export type Transaction = postgres.TransactionSql;
/** Numeric values remain decimal strings in transactions to avoid precision loss. */
export type SqlRow<T extends keyof Database["public"]["Tables"]> = {
    [K in keyof Database["public"]["Tables"][T]["Row"]]: NumberFromPostgres<
        Database["public"]["Tables"][T]["Row"][K]
    >;
};
type NumberFromPostgres<T> = T extends number ? number | string : T;
const shared = globalThis as typeof globalThis & {
    stashPostgres?: postgres.Sql;
    stashPostgresClose?: Promise<void>;
};
/** Shared pool for Drizzle reads and tagged SQL transactional writes. */
export const transactionClient = (): postgres.Sql => {
    if (shared.stashPostgresClose)
        throw new Error("Database connections are closing");

    if (!shared.stashPostgres) {
        const settings = connectionSettings();
        shared.stashPostgres = postgres(settings.url, settings.options);
    }

    return shared.stashPostgres;
};
/** Drain connections during controlled shutdown or integration-test cleanup. */
export const closeDatabase = (): Promise<void> => {
    if (shared.stashPostgresClose) return shared.stashPostgresClose;

    const client = shared.stashPostgres;
    if (!client) return Promise.resolve();

    // Concurrent callers share the drain, and new borrowers wait for it to settle.
    shared.stashPostgresClose = client.end({ timeout: 5 }).finally(() => {
        shared.stashPostgres = undefined;
        shared.stashPostgresClose = undefined;
    });

    return shared.stashPostgresClose;
};
/** The callback contains all business logic and SQL; errors roll back the whole unit. */
export async function inTransaction<T>(
    work: (sql: Transaction) => Promise<T>,
    isolation: "read committed" | "repeatable read" = "read committed",
): Promise<T> {
    return transactionClient().begin(
        `isolation level ${isolation}`,
        async (sql) => {
            // Enforce the configured limits even if a borrower altered its session settings.
            const settings = connectionSettings();
            await sql`select set_config('statement_timeout',${String(settings.statementTimeout)},true),set_config('lock_timeout',${String(settings.lockTimeout)},true),set_config('idle_in_transaction_session_timeout',${String(settings.transactionTimeout)},true)`;

            return work(sql);
        },
    ) as Promise<T>;
}
/** Serialize mutations per owner across all domains, with transaction-scoped locks. */
export async function lockOwner(sql: Transaction, userId: string) {
    const users = await sql<
        { id: string }[]
    >`select id from stash."user" where id=${userId} for update`;
    if (!users.length) throw new DomainError("Sign in to continue", 401);
}
export function requireRow<T>(rows: T[], message = "Record is unavailable"): T {
    if (!rows[0]) throw new DomainError(message);

    return rows[0];
}
