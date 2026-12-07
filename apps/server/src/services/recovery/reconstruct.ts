import { randomBytes } from "node:crypto";
import type pg from "pg";
import { type RecoveryDatabaseReader, validateCandidate } from "./database.js";
import {
    quoteRecoveryIdentifier as identifier,
    type RecoveryQuery,
    type RecoveryTable,
    recoveryCatalog,
} from "./reconstruct-catalog.js";
import { validateRecoveryOwnership } from "./reconstruct-ownership.js";

const MAX_ROW_BYTES = 16 * 1024 ** 2;
const MAX_TOTAL_BYTES = 128 * 1024 ** 3;
const MAX_TOTAL_ROWS = 10_000_000;
const MAX_BATCH_BYTES = 8 * 1024 ** 2;
const MAX_BATCH_ROWS = 100;
const MAX_BATCH_PARAMETERS = 60_000;

const STARTUP_TABLES = new Set([
    "instance_config",
    "notification_job",
    "transaction_category",
    "job_schedule",
    "job_run",
    "job_request",
    "job_lease",
    "redbark_consumer_lease",
    "wealth_snapshot_job",
]);

type Failure =
    | "same_database"
    | "destination_not_empty"
    | "schema_mismatch"
    | "invalid_data"
    | "cancelled"
    | "transaction_required";

export class RecoveryReconstructionError extends Error {
    constructor(readonly code: Failure) {
        super(`Recovery data reconstruction failed (${code})`);
        this.name = "RecoveryReconstructionError";
    }
}

export type RecoveryDataRow = Readonly<Record<string, string | null>>;

interface ReconstructOptions {
    source: RecoveryDatabaseReader;
    /** A trusted, freshly migrated destination inside the caller's explicit transaction. */
    target: pg.Client;
    signal: AbortSignal;
    /** Pure application-owned transformation, normally credential re-encryption with explicit keys. */
    transformRow?: (
        table: string,
        row: RecoveryDataRow,
        signal: AbortSignal,
    ) => Promise<RecoveryDataRow>;
}

/**
 * Use matching PostgreSQL text formats on both ends of the transfer.
 *
 * @param database - The source or destination session inside its own transaction.
 */
const configureTransfer = async (database: RecoveryQuery): Promise<void> => {
    await database.query("SET LOCAL search_path=pg_catalog");
    await database.query("SET LOCAL TimeZone='UTC'");
    await database.query("SET LOCAL DateStyle='ISO,YMD'");
    await database.query("SET LOCAL IntervalStyle='iso_8601'");
    await database.query("SET LOCAL bytea_output='hex'");
    await database.query("SET LOCAL extra_float_digits=3");
    await database.query("SET LOCAL row_security=off");
};

/**
 * Insert a batch into the trusted target using only its fixed writable columns.
 *
 * @param target - The trusted destination connection.
 * @param table - The validated source and destination table definition.
 * @param rows - Data serialized as PostgreSQL text values.
 * @param signal - Cancels the copy before or after each database write.
 */
const insertRows = async (
    target: RecoveryQuery,
    table: RecoveryTable,
    rows: readonly RecoveryDataRow[],
    signal: AbortSignal,
): Promise<void> => {
    if (!rows.length) return;

    signal.throwIfAborted();
    const columns = table.columns.filter((column) => !column.generated);
    const values: (string | null)[] = [];

    // Bind source text as values and take every SQL identifier from the validated catalog
    const expressions = rows.map(
        (row) =>
            `(${columns
                .map((column) => {
                    const value = row[column.name];
                    if (value !== null && typeof value !== "string")
                        throw new RecoveryReconstructionError("invalid_data");
                    values.push(value);

                    return `$${values.length}`;
                })
                .join(",")})`,
    );

    await target.query(
        `INSERT INTO stash.${identifier(table.name)} (${columns.map((column) => identifier(column.name)).join(",")}) VALUES ${expressions.join(",")}`,
        values,
    );
    signal.throwIfAborted();
};

/**
 * Copy table data into an independently trusted schema under the caller's transaction.
 *
 * @param options - The restricted source reader, trusted session and optional row transform.
 *
 * @returns The number of copied tables, rows and source bytes.
 *
 * @throws {RecoveryReconstructionError} If the source or target is incompatible or copying fails.
 *
 * @remarks A savepoint protects the caller's transaction without committing it.
 * The source must stay in its stable read-only snapshot.
 */
export const reconstructRecoveryDataInTransaction = async (
    options: ReconstructOptions,
): Promise<{ tables: number; rows: number; bytes: number }> => {
    const { source, target } = options;
    const signal = AbortSignal.any([options.signal, source.signal]);
    const destination: RecoveryQuery = {
        query: (text, values) =>
            target.query(text, values ? [...values] : undefined),
    };
    let saved = false;
    let cursor: string | undefined;
    try {
        signal.throwIfAborted();
        try {
            await target.query("SAVEPOINT stash_reconstruct_data");
            saved = true;
        } catch {
            throw new RecoveryReconstructionError("transaction_required");
        }

        // Align the text transfer format and confirm the source and target remain separate
        await configureTransfer(source);
        await configureTransfer(destination);
        await target.query("SET LOCAL statement_timeout='10s'");
        await target.query("SET LOCAL lock_timeout='5s'");
        const sourceDatabase = (
            await source.query<{ name: string }>(
                "SELECT pg_catalog.current_database() AS name",
            )
        ).rows[0]?.name;
        const targetDatabase = (
            await target.query<{ name: string }>(
                "SELECT pg_catalog.current_database() AS name",
            )
        ).rows[0]?.name;
        if (
            !sourceDatabase ||
            !targetDatabase ||
            sourceDatabase === targetDatabase
        )
            throw new RecoveryReconstructionError("same_database");

        // Compare trusted migration history and exact catalog shape before reading row data
        let tables: RecoveryTable[];
        try {
            const ledger = await validateCandidate(target, source.migrations);
            if (
                source.migrations.length < 10 ||
                ledger.length !== source.migrations.length
            )
                throw new Error("ledger");
            tables = await recoveryCatalog(destination);
            if (
                JSON.stringify(await recoveryCatalog(source)) !==
                JSON.stringify(tables)
            )
                throw new Error("shape");
        } catch {
            throw new RecoveryReconstructionError("schema_mismatch");
        }

        // Fence the destination and require only expected startup seed data
        const tableList = tables
            .map((table) => `stash.${identifier(table.name)}`)
            .join(",");
        await target.query(`LOCK TABLE ${tableList} IN ACCESS EXCLUSIVE MODE`);
        if ((await target.query('SELECT 1 FROM stash."user" LIMIT 1')).rowCount)
            throw new RecoveryReconstructionError("destination_not_empty");
        for (const table of tables) {
            signal.throwIfAborted();
            if (
                !STARTUP_TABLES.has(table.name) &&
                (
                    await target.query(
                        `SELECT 1 FROM ONLY stash.${identifier(table.name)} LIMIT 1`,
                    )
                ).rowCount
            )
                throw new RecoveryReconstructionError("destination_not_empty");
        }

        // Save destination constraint definitions and trigger modes before the bulk copy
        const foreignKeys = (
            await target.query<{
                table: string;
                name: string;
                definition: string;
            }>(
                `SELECT c.relname AS table,k.conname AS name,pg_catalog.pg_get_constraintdef(k.oid) AS definition FROM pg_catalog.pg_constraint k JOIN pg_catalog.pg_class c ON c.oid=k.conrelid JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='stash' AND k.contype='f' ORDER BY c.relname,k.conname`,
            )
        ).rows;
        const triggers = (
            await target.query<{ table: string; name: string; mode: string }>(
                `SELECT c.relname AS table,t.tgname AS name,t.tgenabled AS mode FROM pg_catalog.pg_trigger t JOIN pg_catalog.pg_class c ON c.oid=t.tgrelid JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='stash' AND NOT t.tgisinternal ORDER BY c.relname,t.tgname`,
            )
        ).rows;
        for (const key of foreignKeys)
            await target.query(
                `ALTER TABLE stash.${identifier(key.table)} DROP CONSTRAINT ${identifier(key.name)}`,
            );
        for (const table of tables)
            await target.query(
                `ALTER TABLE stash.${identifier(table.name)} DISABLE TRIGGER USER`,
            );
        await target.query(`TRUNCATE TABLE ${tableList}`);

        const result = { tables: tables.length, rows: 0, bytes: 0 };

        for (const table of tables) {
            signal.throwIfAborted();
            const columns = table.columns.filter((column) => !column.generated);
            if (!columns.length)
                throw new RecoveryReconstructionError("schema_mismatch");
            cursor = `stash_copy_${randomBytes(8).toString("hex")}`;

            // Bound each serialized row in PostgreSQL before it enters the driver buffer
            const valuesSql = columns
                .map((column) => {
                    const name = identifier(column.name);
                    if (column.kind === "e")
                        return `pg_catalog.enum_out(${name})::pg_catalog.text`;
                    if (column.kind === "d")
                        return `${name}::pg_catalog.${identifier(column.baseName)}::pg_catalog.text`;
                    return `${name}::pg_catalog.text`;
                })
                .join(",");
            await source.query(
                `DECLARE ${identifier(cursor)} NO SCROLL CURSOR FOR SELECT CASE WHEN pg_catalog.octet_length(data)>${MAX_ROW_BYTES} THEN NULL ELSE data END AS data,pg_catalog.octet_length(data) AS bytes FROM (SELECT pg_catalog.json_build_array(${valuesSql})::pg_catalog.text AS data FROM ONLY stash.${identifier(table.name)}) bounded`,
            );
            let batch: RecoveryDataRow[] = [];
            let batchBytes = 0;
            while (true) {
                signal.throwIfAborted();
                const fetched = (
                    await source.query<{ data: string | null; bytes: number }>(
                        `FETCH FORWARD 1 FROM ${identifier(cursor)}`,
                    )
                ).rows;
                if (!fetched.length) break;
                const fetchedRow = fetched[0];
                if (
                    !fetchedRow.data ||
                    fetchedRow.bytes > MAX_ROW_BYTES ||
                    !Number.isSafeInteger(fetchedRow.bytes)
                )
                    throw new RecoveryReconstructionError("invalid_data");

                const values: unknown = JSON.parse(fetchedRow.data);
                if (
                    !Array.isArray(values) ||
                    values.length !== columns.length ||
                    values.some(
                        (value) => value !== null && typeof value !== "string",
                    )
                )
                    throw new RecoveryReconstructionError("invalid_data");
                const row = Object.fromEntries(
                    columns.map((column, index) => [
                        column.name,
                        values[index] as string | null,
                    ]),
                );

                // Transform only validated scalar data and charge both source and transformed sizes
                const transformed = options.transformRow
                    ? await options.transformRow(table.name, row, signal)
                    : row;
                const transformedBytes = Buffer.byteLength(
                    JSON.stringify(transformed),
                );
                if (
                    Object.keys(transformed).length !== columns.length ||
                    transformedBytes > MAX_ROW_BYTES
                )
                    throw new RecoveryReconstructionError("invalid_data");

                batch.push(transformed);
                result.rows++;
                result.bytes += fetchedRow.bytes;
                batchBytes += transformedBytes;
                if (
                    result.bytes > MAX_TOTAL_BYTES ||
                    result.rows > MAX_TOTAL_ROWS
                )
                    throw new RecoveryReconstructionError("invalid_data");

                if (
                    batch.length >=
                        Math.min(
                            MAX_BATCH_ROWS,
                            Math.floor(MAX_BATCH_PARAMETERS / columns.length),
                        ) ||
                    batchBytes >= MAX_BATCH_BYTES
                ) {
                    await insertRows(destination, table, batch, signal);
                    batch = [];
                    batchBytes = 0;
                }
            }

            await insertRows(destination, table, batch, signal);
            await source.query(`CLOSE ${identifier(cursor)}`);
            cursor = undefined;
        }

        // Recreate and validate the trusted constraints against all copied rows
        for (const key of foreignKeys) {
            signal.throwIfAborted();
            await target.query(
                `ALTER TABLE stash.${identifier(key.table)} ADD CONSTRAINT ${identifier(key.name)} ${key.definition.replace(/ NOT VALID$/, "")} NOT VALID`,
            );
            await target.query(
                `ALTER TABLE stash.${identifier(key.table)} VALIDATE CONSTRAINT ${identifier(key.name)}`,
            );
        }

        await validateRecoveryOwnership(destination, signal);

        // Restore the destination's original trigger modes only after ownership validation
        for (const trigger of triggers) {
            const mode = {
                O: "ENABLE",
                D: "DISABLE",
                R: "ENABLE REPLICA",
                A: "ENABLE ALWAYS",
            }[trigger.mode];
            if (!mode) throw new RecoveryReconstructionError("schema_mismatch");
            await target.query(
                `ALTER TABLE stash.${identifier(trigger.table)} ${mode} TRIGGER ${identifier(trigger.name)}`,
            );
        }

        signal.throwIfAborted();
        await target.query("RELEASE SAVEPOINT stash_reconstruct_data");

        return result;
    } catch (error) {
        // Roll back table and trigger changes without consuming the caller's transaction
        if (saved)
            await target
                .query("ROLLBACK TO SAVEPOINT stash_reconstruct_data")
                .catch(() => {});
        if (signal.aborted) throw new RecoveryReconstructionError("cancelled");
        throw error instanceof RecoveryReconstructionError
            ? error
            : new RecoveryReconstructionError("invalid_data");
    } finally {
        if (cursor)
            await source.query(`CLOSE ${identifier(cursor)}`).catch(() => {});
    }
};
