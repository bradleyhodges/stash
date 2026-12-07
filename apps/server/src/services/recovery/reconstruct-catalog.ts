import type pg from "pg";
import { z } from "zod";

export interface RecoveryQuery {
    query<Row extends pg.QueryResultRow = pg.QueryResultRow>(
        text: string,
        values?: readonly unknown[],
    ): Promise<pg.QueryResult<Row>>;
}

export const excludedRecoveryTables = [
    "schema_migration",
    "recovery_commit",
] as const;

const MAX_RECOVERY_TABLES = 1_000;
const MAX_RECOVERY_COLUMNS = 10_000;
const IDENTIFIER_SCHEMA = z.string().regex(/^[a-zA-Z_][a-zA-Z_0-9]{0,62}$/);

const COLUMN_SCHEMA = z.strictObject({
    table: IDENTIFIER_SCHEMA,
    name: IDENTIFIER_SCHEMA,
    type: z.string().min(1).max(200),
    namespace: IDENTIFIER_SCHEMA,
    typeName: IDENTIFIER_SCHEMA,
    kind: z.enum(["b", "d", "e"]),
    baseNamespace: z.string().max(63),
    baseName: z.string().max(63),
    enumLabels: z.array(z.string().max(63)).max(64),
    generated: z.enum(["", "s", "v"]),
    identity: z.literal(""),
});

export type RecoveryColumn = z.infer<typeof COLUMN_SCHEMA>;

export interface RecoveryTable {
    name: string;
    columns: RecoveryColumn[];
}

/**
 * Quote a catalog name after validating PostgreSQL's restricted identifier form.
 *
 * @param name - The locally trusted table, column or type name.
 *
 * @returns A quoted identifier safe to interpolate after catalog validation.
 */
export const quoteRecoveryIdentifier = (name: string): string =>
    `"${IDENTIFIER_SCHEMA.parse(name)}"`;

/**
 * Read a bounded manifest of ordinary, non-inherited Stash tables and scalar column types.
 *
 * @param database - The isolated source or trusted target query adapter.
 *
 * @returns A deterministic table and column manifest for schema comparison.
 *
 * @remarks Compare domain bases and enum labels as data without importing their definitions.
 */
export const recoveryCatalog = async (
    database: RecoveryQuery,
): Promise<RecoveryTable[]> => {
    const tables = await database.query<{
        name: string;
        kind: string;
        inherited: boolean;
    }>(
        `
        SELECT c.relname AS name,c.relkind AS kind,
            (c.relispartition OR EXISTS(SELECT 1 FROM pg_catalog.pg_inherits i WHERE i.inhrelid=c.oid OR i.inhparent=c.oid)) AS inherited
        FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
        WHERE n.nspname='stash' AND c.relkind IN ('r','p','f') AND NOT(c.relname=ANY($1::text[]))
        ORDER BY c.relname COLLATE "C" LIMIT 1001`,
        [excludedRecoveryTables],
    );
    if (
        !tables.rows.length ||
        tables.rows.length > MAX_RECOVERY_TABLES ||
        tables.rows.some((table) => table.kind !== "r" || table.inherited)
    )
        throw new Error("invalid_recovery_catalog");

    // Inspect declared scalar types without importing source defaults or triggers
    const columns = await database.query(
        `
        SELECT c.relname AS table,a.attname AS name,pg_catalog.format_type(a.atttypid,a.atttypmod) AS type,
            tn.nspname AS namespace,t.typname AS "typeName",t.typtype AS kind,
            COALESCE(bn.nspname,'') AS "baseNamespace",COALESCE(bt.typname,'') AS "baseName",
            ARRAY(SELECT e.enumlabel::text FROM pg_catalog.pg_enum e WHERE e.enumtypid=t.oid ORDER BY e.enumsortorder LIMIT 65) AS "enumLabels",
            a.attgenerated AS generated,a.attidentity AS identity
        FROM pg_catalog.pg_attribute a JOIN pg_catalog.pg_class c ON c.oid=a.attrelid
        JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
        JOIN pg_catalog.pg_type t ON t.oid=a.atttypid JOIN pg_catalog.pg_namespace tn ON tn.oid=t.typnamespace
        LEFT JOIN pg_catalog.pg_type bt ON bt.oid=t.typbasetype LEFT JOIN pg_catalog.pg_namespace bn ON bn.oid=bt.typnamespace
        WHERE n.nspname='stash' AND c.relkind='r' AND a.attnum>0 AND NOT a.attisdropped
            AND NOT(c.relname=ANY($1::text[]))
        ORDER BY c.relname COLLATE "C",a.attnum LIMIT 10001`,
        [excludedRecoveryTables],
    );
    const parsed = z
        .array(COLUMN_SCHEMA)
        .max(MAX_RECOVERY_COLUMNS)
        .parse(columns.rows);
    if (
        parsed.some((column) =>
            column.kind === "b"
                ? column.namespace !== "pg_catalog"
                : column.namespace !== "stash" ||
                  (column.kind === "d" &&
                      column.baseNamespace !== "pg_catalog"),
        )
    )
        throw new Error("invalid_recovery_type");

    return tables.rows.map((table) => ({
        name: IDENTIFIER_SCHEMA.parse(table.name),
        columns: parsed.filter((column) => column.table === table.name),
    }));
};
