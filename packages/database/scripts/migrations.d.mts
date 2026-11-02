import type { Client } from "pg";

/** Canonical checksums of installed SQL and companion sources, in migration order. */
export function migrationManifest(): Promise<
    { name: string; sha256: string }[]
>;

/** Apply trusted migrations transactionally, optionally stopping at an exact installed prefix. */
export function migrateDatabase(
    client: Client,
    options?: {
        through?: string;
        onProgress?: (completed: number, total: number) => void;
    },
): Promise<void>;
