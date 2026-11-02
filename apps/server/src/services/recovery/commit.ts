import type pg from "pg";
import { z } from "zod";

const operationId = z.uuid();

/** Read currently visible evidence; an absent row alone cannot resolve an in-flight COMMIT. */
export const hasRecoveryCommit = async (
    client: pg.Client,
    operation: string,
): Promise<boolean> => {
    const id = operationId.parse(operation);
    const result = await client.query<{ committed: boolean }>(
        "SELECT EXISTS (SELECT 1 FROM stash.recovery_commit WHERE singleton AND operation=$1::uuid) AS committed",
        [id],
    );
    return result.rows[0]?.committed === true;
};

/**
 * Resolve uncertainty on a fresh dedicated owner connection. The original
 * restoration holds this transaction lock through COMMIT, so acquiring it proves
 * that transaction has finished before a new READ COMMITTED snapshot reads evidence.
 * A timeout/error is unknown, never rollback. This helper owns its transaction.
 */
export const resolveRecoveryCommit = async (
    client: pg.Client,
    operation: string,
): Promise<boolean> => {
    operationId.parse(operation);
    await client.query("BEGIN ISOLATION LEVEL READ COMMITTED");
    try {
        await client.query("SELECT pg_catalog.pg_advisory_xact_lock(782341,2)");
        const committed = await hasRecoveryCommit(client, operation);
        await client.query("COMMIT");
        return committed;
    } catch (error) {
        await client.query("ROLLBACK");
        throw error;
    }
};

/**
 * Add the private journal identity inside the caller's data-restoration transaction.
 * The savepoint refuses accidental autocommit use. A different operation cannot
 * overwrite previously committed evidence, and retries of the same operation are safe.
 */
export const recordRecoveryCommit = async (
    client: pg.Client,
    operation: string,
): Promise<void> => {
    const id = operationId.parse(operation);
    await client.query("SAVEPOINT stash_recovery_commit");
    try {
        const result = await client.query(
            "INSERT INTO stash.recovery_commit(singleton,operation) VALUES(true,$1::uuid) ON CONFLICT(singleton) DO UPDATE SET operation=EXCLUDED.operation WHERE stash.recovery_commit.operation=EXCLUDED.operation RETURNING operation",
            [id],
        );
        if (result.rowCount !== 1)
            throw new Error(
                "A different recovery operation is already committed",
            );
        await client.query("RELEASE SAVEPOINT stash_recovery_commit");
    } catch (error) {
        await client.query("ROLLBACK TO SAVEPOINT stash_recovery_commit");
        await client.query("RELEASE SAVEPOINT stash_recovery_commit");
        throw error;
    }
};
