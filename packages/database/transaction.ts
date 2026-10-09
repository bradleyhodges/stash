import "server-only";
import postgres from "postgres";
import { DomainError } from "./query";
import { supabaseRootCa } from "./supabase-ca";
import type { Database } from "./types/supabase";

export type Transaction = postgres.TransactionSql;
/** Numeric values remain decimal strings in transactions to avoid precision loss. */
export type SqlRow<T extends keyof Database["public"]["Tables"]> = {
    [K in keyof Database["public"]["Tables"][T]["Row"]]: NumberFromPostgres<
        Database["public"]["Tables"][T]["Row"][K]
    >;
};
type NumberFromPostgres<T> = T extends number ? number | string : T;
let client: postgres.Sql | undefined;
export function transactionClient() {
    if (client) return client;
    const url = process.env.DATABASE_URL;
    if (!url)
        throw new DomainError("Database transactions are not configured", 503);
    client = postgres(url, {
        prepare: false,
        max: 3,
        idle_timeout: 20,
        connect_timeout: 10,
        max_lifetime: 1800,
        ssl: {
            rejectUnauthorized: true,
            ca:
                process.env.DATABASE_SSL_CA?.replace(/\\n/g, "\n") ??
                supabaseRootCa,
        },
        connection: { application_name: "stash" },
        types: {
            dateText: {
                to: 1082,
                from: [1082, 1114, 1184],
                serialize: (value: unknown) => String(value),
                parse: (value: string) => value,
            },
        },
        onnotice: () => {},
    });
    return client;
}
/** The callback contains all business logic and SQL; errors roll back the whole unit. */
export async function inTransaction<T>(
    work: (sql: Transaction) => Promise<T>,
    isolation: "read committed" | "repeatable read" = "read committed",
): Promise<T> {
    return transactionClient().begin(
        `isolation level ${isolation}`,
        async (sql) => {
            // Transaction poolers reject startup timeout parameters; SET LOCAL cannot leak to another borrower.
            await sql`select set_config('statement_timeout','15000',true),set_config('lock_timeout','5000',true),set_config('idle_in_transaction_session_timeout','20000',true)`;
            return work(sql);
        },
    ) as Promise<T>;
}
/** Serialize mutations per owner across all domains, with transaction-scoped locks. */
export async function lockOwner(sql: Transaction, userId: string) {
    const users = await sql<
        { id: string }[]
    >`select id from public."User" where id=${userId} for update`;
    if (!users.length) throw new DomainError("Sign in to continue", 401);
}
export function requireRow<T>(rows: T[], message = "Record is unavailable"): T {
    if (!rows[0]) throw new DomainError(message);
    return rows[0];
}
