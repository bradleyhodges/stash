import "server-only";

import { drizzle } from "drizzle-orm/postgres-js";

import { transactionClient } from "../transaction";

export type DatabaseClient = ReturnType<typeof getDatabase>;

/**
 * Build a Drizzle facade over the shared pool while keeping tagged SQL writes
 * on the Postgres.js wire encoders configured for that pool.
 */
export const getDatabase = () => {
    const client = transactionClient();
    const serializers = client.options.serializers;

    // Keep Drizzle's temporal serializers local to construction so tagged SQL
    // continues to use the shared pool's original Postgres.js encoders.
    client.options.serializers = { ...serializers };
    try {
        return drizzle({ client });
    } finally {
        client.options.serializers = serializers;
    }
};
