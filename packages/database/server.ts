import "server-only";

import { getDatabase } from "./drizzle/client";

export type { DatabaseClient } from "./drizzle/client";
export { getDatabase } from "./drizzle/client";
/** Shared asynchronous factory retained for server call sites. */
export async function createDatabaseClient() {
    return getDatabase();
}
