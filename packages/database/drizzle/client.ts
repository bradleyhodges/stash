import "server-only";

import { drizzle, postgresJsCodecs } from "drizzle-orm/postgres-js";

import { transactionClient } from "../transaction";

export type DatabaseClient = ReturnType<typeof getDatabase>;

/** Build a typed query facade over the application's single shared connection pool. */
export function getDatabase() {
    const client = transactionClient();
    const json = client.options.serializers[114];
    const jsonb = client.options.serializers[3802];
    const database = drizzle({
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
    // Drizzle replaces these with identity serializers; tagged sql.json() writes share this pool.
    client.options.serializers[114] = json;
    client.options.serializers[3802] = jsonb;

    return database;
}
