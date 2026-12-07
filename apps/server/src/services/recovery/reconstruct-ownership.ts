import {
    quoteRecoveryIdentifier as identifier,
    type RecoveryQuery,
} from "./reconstruct-catalog.js";

/**
 * Validate owner links that ordinary referential integrity does not fully express.
 *
 * @param target - The reconstructed trusted-schema destination.
 * @param signal - Cancels validation between ownership checks.
 *
 * @throws {Error} If a restored association references another user's data.
 *
 * @remarks Historical links can point to archived records, so mutation-time availability
 * rules are deliberately excluded from this check.
 */
export const validateRecoveryOwnership = async (
    target: RecoveryQuery,
    signal: AbortSignal,
): Promise<void> => {
    // Validate owner equality for legacy foreign keys while allowing shared employers
    const links = await target.query<{
        child: string;
        parent: string;
        childColumns: string[];
        parentColumns: string[];
    }>(`
        SELECT c.relname AS child,p.relname AS parent,
            ARRAY(SELECT a.attname::text FROM unnest(k.conkey) WITH ORDINALITY x(num,position) JOIN pg_catalog.pg_attribute a ON a.attrelid=c.oid AND a.attnum=x.num ORDER BY x.position) AS "childColumns",
            ARRAY(SELECT a.attname::text FROM unnest(k.confkey) WITH ORDINALITY x(num,position) JOIN pg_catalog.pg_attribute a ON a.attrelid=p.oid AND a.attnum=x.num ORDER BY x.position) AS "parentColumns"
        FROM pg_catalog.pg_constraint k JOIN pg_catalog.pg_class c ON c.oid=k.conrelid
        JOIN pg_catalog.pg_class p ON p.oid=k.confrelid
        WHERE k.contype='f' AND c.relnamespace='stash'::regnamespace AND p.relnamespace='stash'::regnamespace
        AND EXISTS(SELECT 1 FROM pg_catalog.pg_attribute a WHERE a.attrelid=c.oid AND a.attname='user' AND NOT a.attisdropped)
        AND EXISTS(SELECT 1 FROM pg_catalog.pg_attribute a WHERE a.attrelid=p.oid AND a.attname='user' AND NOT a.attisdropped)`);

    for (const link of links.rows) {
        signal.throwIfAborted();
        const condition = link.childColumns
            .map(
                (column, index) =>
                    `c.${identifier(column)}=p.${identifier(link.parentColumns[index])}`,
            )
            .join(" AND ");
        const invalid = await target.query(
            `SELECT 1 FROM stash.${identifier(link.child)} c JOIN stash.${identifier(link.parent)} p ON ${condition} WHERE c."user" IS DISTINCT FROM p."user" ${link.parent === "employer" ? 'AND p."user" IS NOT NULL' : ""} LIMIT 1`,
        );
        if (invalid.rowCount) throw new Error("recovery_owner_mismatch");
    }

    // Validate polymorphic associations that lack a foreign key to their selected table
    const checks = [
        `SELECT 1 FROM stash.asset_valuation v WHERE NOT EXISTS (
            SELECT 1 FROM stash.property a WHERE v.kind='property' AND a.id=v.asset_id AND a."user"=v."user"
            UNION ALL SELECT 1 FROM stash.vehicle a WHERE v.kind='vehicle' AND a.id=v.asset_id AND a."user"=v."user"
            UNION ALL SELECT 1 FROM stash.other_asset a WHERE v.kind='other' AND a.id=v.asset_id AND a."user"=v."user") LIMIT 1`,
        ...["income_assignment", "income_rule"].map(
            (table) => `SELECT 1 FROM stash.${identifier(table)} i WHERE
            (i.target_type='employment' AND NOT EXISTS(SELECT 1 FROM stash.employment e WHERE e.id=i.target_id AND e."user"=i."user")) OR
            (i.target_type='rental' AND NOT EXISTS(SELECT 1 FROM stash.rental_income r WHERE r.id=i.target_id AND r."user"=i."user")) LIMIT 1`,
        ),
        `SELECT 1 FROM stash.income_assignment i WHERE
            (i.provider='bank' AND NOT EXISTS(SELECT 1 FROM stash.redbark_transaction t JOIN stash.redbark_account a ON a.id=t.account_id AND a.user_redbark_id=t.user_redbark_id WHERE t.id=i.transaction_id AND t.user_redbark_id=i.connection_id AND t.account_id=i.account_id AND a."user"=i."user")) OR
            (i.provider='stripe' AND NOT EXISTS(SELECT 1 FROM stash.stripe_transaction t WHERE t.id=i.transaction_id AND t.connection_id::text=i.connection_id AND t."user"=i."user")) LIMIT 1`,
        `SELECT 1 FROM stash.income_rule i WHERE i.provider='bank' AND (
            (i.connection_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM stash.user_redbark c WHERE c.id=i.connection_id AND c."user"=i."user")) OR
            (i.account_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM stash.redbark_account a WHERE a.id=i.account_id AND a."user"=i."user" AND (i.connection_id IS NULL OR a.user_redbark_id=i.connection_id)))) LIMIT 1`,
        `SELECT 1 FROM stash.income_rule i WHERE i.provider='stripe' AND (
            (i.connection_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM stash.stripe_connection c WHERE c.id::text=i.connection_id AND c."user"=i."user")) OR
            (i.account_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM stash.stripe_connection c WHERE c.id=i.account_id AND c."user"=i."user" AND (i.connection_id IS NULL OR c.id::text=i.connection_id)))) LIMIT 1`,
        ...["source_key", "funding_source_key"].map(
            (
                column,
            ) => `SELECT 1 FROM stash.budget_assignment b WHERE b.${identifier(column)} IS NOT NULL AND NOT EXISTS(
            SELECT 1 FROM stash.employment e WHERE b.${identifier(column)}='employment:'||e.id AND e."user"=b."user"
            UNION ALL SELECT 1 FROM stash.rental_income r WHERE b.${identifier(column)}='rental:'||r.id AND r."user"=b."user"
            UNION ALL SELECT 1 FROM stash.budget d WHERE b.${identifier(column)}='budget:'||d.id AND d."user"=b."user"
            UNION ALL SELECT 1 FROM stash.liability l WHERE b.${identifier(column)}='liability:'||l.id AND l."user"=b."user") LIMIT 1`,
        ),
    ];

    for (const query of checks) {
        signal.throwIfAborted();
        if ((await target.query(query)).rowCount)
            throw new Error("recovery_owner_mismatch");
    }

    signal.throwIfAborted();
};
