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

    // Drizzle installs pass-through serializers during synchronous construction. Keep those
    // writes off the live registry that Postgres.js uses to encode arrays and JSON on the wire.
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
