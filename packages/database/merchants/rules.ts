import "server-only";

import {
    acceptedCatalogueVersions,
    catalogueVersion,
    fromRedbark,
    type MatchResult,
    matchTransaction,
    type TransactionInput,
} from "@repo/txn-merchant";
import { type CatalogueIcon, icons } from "@repo/txn-merchant/icons";

import type { Transaction } from "../transaction";
import { persistRuleMerchants } from "./rule-merchants";

export interface MerchantCatalogue {
    version: string;
    match(input: TransactionInput): MatchResult;
    icons: Readonly<Record<string, CatalogueIcon>>;
}
export const bundledCatalogue: MerchantCatalogue = {
    version: catalogueVersion,
    match: matchTransaction,
    icons,
};
export interface RuleScope {
    sourceAccountId: string;
    accountId: string;
    ids: string[];
}
export interface RulePassResult {
    processed: number;
    matched: number;
    ambiguous: number;
    remaining: boolean;
    version: string;
}
interface RuleRow {
    user_redbark_id: string;
    account_id: string;
    id: string;
    description: string | null;
    amount: string | null;
    currency: string | null;
    merchant_id: string | null;
    merchant_rule_id: string | null;
}

/** Only merchants whose live transactions have all been evaluated may consume provider quota. */
export async function merchantRulesReady(
    sql: Transaction,
    id: string,
    version = catalogueVersion,
) {
    const versions = sql(acceptedCatalogueVersions(version));
    const [row] = await sql<{ ready: boolean }[]>`select
        exists(select 1 from stash.redbark_transaction where merchant_id=${id} and deleted_at is null)
        and not exists(select 1 from stash.redbark_transaction where merchant_id=${id} and deleted_at is null
            and (merchant_rule_version is null or merchant_rule_version not in ${versions})) as ready`;

    return row?.ready === true;
}

/** Bounded, restartable rematching. No provider calls or cross-owner identifier shortcuts. */
export async function applyMerchantRules(
    sql: Transaction,
    limit = 200,
    scope?: RuleScope,
    catalogue: MerchantCatalogue = bundledCatalogue,
): Promise<RulePassResult> {
    if (!Number.isInteger(limit) || limit < 1 || limit > 1000)
        throw new Error("invalid_rule_batch_limit");
    const scoped = scope
        ? sql`and t.user_redbark_id in (select id from stash.user_redbark where remote_id=${scope.sourceAccountId}) and exists(select 1 from stash.redbark_account a where a.id=t.account_id and a.user_redbark_id=t.user_redbark_id and a.remote_id=${scope.accountId}) and t.remote_id in ${sql(scope.ids)}`
        : sql``;
    if (scope && !scope.ids.length)
        return {
            processed: 0,
            matched: 0,
            ambiguous: 0,
            remaining: false,
            version: catalogue.version,
        };
    const versions = sql(acceptedCatalogueVersions(catalogue.version));
    const rows = await sql<
        RuleRow[]
    >`select t.user_redbark_id,t.account_id,t.id,t.description,t.amount::text,t.currency,t.merchant_id,t.merchant_rule_id
        from stash.redbark_transaction t where t.deleted_at is null
        and (t.merchant_rule_version is null or t.merchant_rule_version not in ${versions}) ${scoped}
        order by t.merchant_rule_version nulls first,t.user_redbark_id,t.account_id,t.id limit ${limit} for update of t skip locked`;
    const result: RulePassResult = {
        processed: rows.length,
        matched: 0,
        ambiguous: 0,
        remaining: false,
        version: catalogue.version,
    };
    // Resolve rule merchants in stable order across batches to avoid reversed locks.
    const matches = rows.map((row) => ({
        row,
        match: catalogue.match(fromRedbark(row)),
    }));
    // Restore fallback links before locking curated merchants: ingestion also locks
    // fallback merchants first, so reversing that order could deadlock.
    const restores = matches
        .filter(
            ({ row, match }) =>
                match.status !== "matched" && row.merchant_rule_id,
        )
        .map(({ row }) => ({
            user_redbark_id: row.user_redbark_id,
            account_id: row.account_id,
            id: row.id,
        }));
    const restored = restores.length
        ? await sql<
              Pick<
                  RuleRow,
                  "user_redbark_id" | "account_id" | "id" | "merchant_id"
              >[]
          >`update stash.redbark_transaction t set payload=t.payload
        from jsonb_to_recordset(${sql.json(restores)}) as v(user_redbark_id text,account_id text,id text)
        where t.user_redbark_id=v.user_redbark_id and t.account_id=v.account_id and t.id=v.id returning t.user_redbark_id,t.account_id,t.id,t.merchant_id`
        : [];
    const key = (row: Pick<RuleRow, "user_redbark_id" | "account_id" | "id">) =>
        JSON.stringify([row.user_redbark_id, row.account_id, row.id]);
    const fallbackIds = new Map(
        restored.map((row) => [key(row), row.merchant_id]),
    );
    const matchedRules = new Map(
        matches.flatMap(({ match }) =>
            match.status === "matched"
                ? [[match.rule.id, match.rule] as const]
                : [],
        ),
    );
    const merchantIds = await persistRuleMerchants(
        sql,
        [...matchedRules.values()],
        catalogue,
    );
    const updates = matches.map(({ row, match }) => {
        const matched = match.status === "matched";
        if (matched) result.matched++;
        if (match.status === "ambiguous") result.ambiguous++;

        return {
            user_redbark_id: row.user_redbark_id,
            account_id: row.account_id,
            id: row.id,
            merchant_id: matched
                ? (merchantIds.get(match.rule.id) ?? null)
                : fallbackIds.has(key(row))
                  ? (fallbackIds.get(key(row)) ?? null)
                  : row.merchant_id,
            rule_id: matched ? match.rule.id : null,
        };
    });
    if (updates.length)
        await sql`update stash.redbark_transaction t set merchant_id=v.merchant_id,merchant_rule_id=v.rule_id,merchant_rule_version=${catalogue.version}
        from jsonb_to_recordset(${sql.json(updates)}) as v(user_redbark_id text,account_id text,id text,merchant_id text,rule_id text)
        where t.user_redbark_id=v.user_redbark_id and t.account_id=v.account_id and t.id=v.id`;
    const [pending] = await sql<
        { remaining: boolean }[]
    >`select exists(select 1 from stash.redbark_transaction t where t.deleted_at is null
        and (t.merchant_rule_version is null or t.merchant_rule_version not in ${versions}) ${scoped}) as remaining`;
    result.remaining = pending?.remaining === true;

    return result;
}
