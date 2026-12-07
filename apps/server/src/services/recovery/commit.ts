import type pg from "pg";
import { z } from "zod";

const OPERATION_ID_SCHEMA = z.uuid();

/**
 * Read currently visible evidence that the restore transaction committed.
 *
 * @param client - The owner session reading the private marker.
 * @param operation - The operation UUID from the filesystem journal.
 *
 * @returns Whether this transaction snapshot sees the operation's commit marker.
 *
 * @remarks An absent row alone cannot resolve an in-flight COMMIT.
 */
export const hasRecoveryCommit = async (
    client: pg.Client,
    operation: string,
): Promise<boolean> => {
    const id = OPERATION_ID_SCHEMA.parse(operation);
    const result = await client.query<{ committed: boolean }>(
        "SELECT EXISTS (SELECT 1 FROM stash.recovery_commit WHERE singleton AND operation=$1::uuid) AS committed",
        [id],
    );

    return result.rows[0]?.committed === true;
};

/**
 * Resolve commit uncertainty on a fresh dedicated owner connection.
 *
 * @param client - The dedicated session that will own the verification transaction.
 * @param operation - The operation UUID from the filesystem journal.
 *
 * @returns The durable commit decision once the original restore has settled.
 *
 * @remarks A timeout or connection error leaves the outcome unknown.
 */
export const resolveRecoveryCommit = async (
    client: pg.Client,
    operation: string,
): Promise<boolean> => {
    OPERATION_ID_SCHEMA.parse(operation);
    await client.query("BEGIN ISOLATION LEVEL READ COMMITTED");
    try {
        // Acquire the restore lock before reading a fresh snapshot of the marker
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
 *
 * @param client - The caller's live transaction holding the restore lock.
 * @param operation - The operation UUID to persist with the restored data.
 *
 * @throws {Error} If the caller has no transaction or another operation already committed.
 */
export const recordRecoveryCommit = async (
    client: pg.Client,
    operation: string,
): Promise<void> => {
    const id = OPERATION_ID_SCHEMA.parse(operation);

    // Require a caller transaction and allow retries of the same operation only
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
