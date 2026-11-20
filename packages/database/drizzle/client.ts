import "server-only";

import { drizzle, postgresJsCodecs } from "drizzle-orm/postgres-js";

import { transactionClient } from "../transaction";

export type DatabaseClient = ReturnType<typeof getDatabase>;

/**
 * Build a Drizzle facade over the shared pool while keeping tagged SQL writes
 * on the Postgres.js wire encoders configured for that pool.
 */
export const getDatabase = () => {
    const client = transactionClient();
    const serializers = client.options.serializers;

    // Drizzle installs identity serializers synchronously. Give it a copy so those
    // assignments cannot replace the pool's native date-array and JSON encoders.
    client.options.serializers = { ...serializers };
    try {
        return drizzle({
            client,
            codecs: {
                ...postgresJsCodecs,
                json: {
                    ...postgresJsCodecs.json,
                    normalizeParam: (value) => value,
                },
                jsonb: {
                    ...postgresJsCodecs.jsonb,
                    normalizeParam: (value) => value,
                },
            },
        });
    } finally {
        client.options.serializers = serializers;
    }
};
