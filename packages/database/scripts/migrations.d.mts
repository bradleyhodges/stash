import type { Client } from "pg";

/** Apply the existing transactional, checksum-verified bootstrap under its advisory lock. */
export function migrateDatabase(client: Client): Promise<void>;
