import "server-only";

import { acceptedCatalogueVersions, type Rule } from "@repo/txn-merchant";
import type { Transaction } from "../transaction";
import { merchantDomain, merchantWebsite } from "./identity";
import type { MerchantCatalogue } from "./rules";

/**
 * Refreshes identities already used by local transactions after a catalogue metadata release.
 *
 * @param sql - The transaction holding the snapshot the caller is activating.
 * @param rules - The complete validated rules for that release.
 * @param catalogue - The catalogue metadata and verified artwork for those rules.
 */
export const refreshCatalogueMerchants = async (
    sql: Transaction,
    rules: readonly Rule[],
    catalogue: MerchantCatalogue,
): Promise<void> => {
    const keys = [
        ...new Set(
            Object.values(catalogue.hostedMerchants ?? {}).map(({ id }) =>
                hostedLookupKey(catalogue, id),
            ),
        ),
    ];
    if (!keys.length) return;

    // Refresh only identities already in use locally, so catalogue size does not determine local merchant writes
    const rows = await sql<
        { lookup_key: string }[]
    >`select lookup_key from stash.merchant where lookup_key in ${sql(keys)}`;
    const existing = new Set(rows.map((row) => row.lookup_key));
    const relevant = rules.filter((rule) => {
        const hosted = catalogue.hostedMerchants?.[rule.id];
        return hosted && existing.has(hostedLookupKey(catalogue, hosted.id));
    });
    await persistRuleMerchants(sql, relevant, catalogue);
};

/**
 * Persists curated identities, artwork and enrichment jobs in batches.
 *
 * @param sql - The transaction that owns the merchant and job locks.
 * @param rules - The matched catalogue rules to persist.
 * @param catalogue - The versioned rules and artwork bundle.
 *
 * @returns A map from catalogue rule IDs to their private merchant IDs.
 */
export const persistRuleMerchants = async (
    sql: Transaction,
    rules: Rule[],
    catalogue: MerchantCatalogue,
): Promise<Map<string, string>> => {
    const ids = new Map<string, string>();
    if (!rules.length) return ids;

    // Group multiple hosted rules for the same merchant before locking that identity once
    const ruleKeys = new Map<string, string>();
    const representatives = new Map<string, Rule>();
    for (const rule of [...rules].sort((a, b) => a.id.localeCompare(b.id))) {
        const hosted = catalogue.hostedMerchants?.[rule.id];
        const key = hosted
            ? hostedLookupKey(catalogue, hosted.id)
            : `rule:${rule.id}`;
        ruleKeys.set(rule.id, key);
        if (!representatives.has(key)) representatives.set(key, rule);
    }
    const entries = [...representatives.entries()]
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, rule]) => {
            const name =
                catalogue.hostedMerchants?.[rule.id]?.name ??
                rule.identity.brand;
            return { lookup_key: key, merchant_name: name, descriptor: name };
        });
    const merchants = await sql<
        {
            id: string;
            lookup_key: string;
            identity: {
                catalogue_version?: string;
                metadata_version?: string;
                domain?: string | null;
                icon_source?: string | null;
            } | null;
        }[]
    >`insert into stash.merchant ${sql(entries)} on conflict(lookup_key) do update set last_seen_at=now() returning id,lookup_key,identity`;
    const byKey = new Map(
        merchants.map((merchant) => [merchant.lookup_key, merchant]),
    );
    for (const [ruleId, key] of ruleKeys) {
        const merchant = byKey.get(key);
        if (!merchant) throw new Error("catalogue_merchant_missing");
        ids.set(ruleId, merchant.id);
    }
    const versions = acceptedCatalogueVersions(catalogue.version);

    // Leave current metadata and artwork untouched while allowing display-only releases to refresh them
    const updates = [...representatives].flatMap(([key, rule]) => {
        const merchant = byKey.get(key);
        if (!merchant) throw new Error("catalogue_merchant_missing");
        const hosted = catalogue.hostedMerchants?.[rule.id];
        const version = merchant.identity?.catalogue_version;
        if (
            version &&
            versions.includes(version) &&
            (!catalogue.metadataVersion ||
                merchant.identity?.metadata_version ===
                    catalogue.metadataVersion)
        )
            return [];
        const icon = catalogue.icons[rule.id];
        const identity = {
            ...rule.identity,
            brand: hosted?.name ?? rule.identity.brand,
            brand_name: hosted?.brandName ?? null,
            coordinates: hosted?.location ?? null,
            hosted_id: hosted?.id ?? null,
            domain: merchantDomain(hosted?.domain ?? rule.identity.domain),
            description:
                hosted?.description ?? rule.identity.description ?? null,
            help: merchantWebsite(hosted?.helpUrl ?? rule.identity.help),
            entity: rule.identity.entity ?? null,
            location: hosted?.locality ?? rule.identity.location ?? null,
            abn: rule.identity.abn ?? null,
            phone: rule.identity.phone ?? null,
            confidence: null,
            source: "txn_merchant",
            model: null,
            evidence: [],
            rule_id: rule.id,
            catalogue_version: catalogue.version,
            metadata_version: catalogue.metadataVersion ?? null,
            icon_source: icon ? "catalogue" : null,
        };

        return [
            {
                id: merchant.id,
                identity,
                brand: identity.brand,
                remove_logo:
                    merchant.identity?.domain !== identity.domain ||
                    merchant.identity?.icon_source === "catalogue",
                needs_logo: !icon && Boolean(identity.domain),
                icon,
            },
        ];
    });
    if (!updates.length) return ids;

    // Keep the merchant-before-job lock order used by ingestion and command writes
    await sql`select merchant_id from stash.merchant_enrichment_job where merchant_id in ${sql(updates.map((row) => row.id))} order by merchant_id for update`;
    const remove = updates
        .filter((row) => row.remove_logo)
        .map((row) => row.id);
    if (remove.length)
        await sql`delete from stash.merchant_logo where merchant_id in ${sql(remove)}`;
    await sql`update stash.merchant m set merchant_name=v.brand,descriptor=v.brand,identity=v.identity,identified_at=now(),refresh_after=now()+interval '1 year'
        from jsonb_to_recordset(${sql.json(updates.map(({ id, brand, identity }) => ({ id, brand, identity })))}) as v(id text,brand text,identity jsonb) where m.id=v.id`;

    // Store catalogue artwork or reuse verified cached artwork for the same official domain
    const artwork = updates.flatMap((row) =>
        row.icon
            ? [
                  {
                      id: row.id,
                      base64: row.icon.base64,
                      content_type: row.icon.content_type,
                      domain:
                          row.identity.domain ?? `rule:${row.identity.rule_id}`,
                  },
              ]
            : [],
    );
    if (artwork.length)
        await sql`insert into stash.merchant_logo(merchant_id,content,content_type,domain,expires_at)
        select id,decode(base64,'base64'),content_type,domain,'infinity'::timestamptz from jsonb_to_recordset(${sql.json(artwork)}) as v(id text,base64 text,content_type text,domain text)
        on conflict(merchant_id) do update set content=excluded.content,content_type=excluded.content_type,sha256=null,domain=excluded.domain,fetched_at=now(),expires_at=excluded.expires_at`;
    await sql`insert into stash.merchant_logo(merchant_id,content,content_type,domain,expires_at)
        select v.id,l.content,l.content_type,l.domain,l.expires_at
        from jsonb_to_recordset(${sql.json(updates.filter((row) => row.needs_logo).map((row) => ({ id: row.id, domain: row.identity.domain })))}) as v(id text,domain text)
        cross join lateral (select content,content_type,domain,expires_at from stash.merchant_logo where domain=v.domain and expires_at>now() and sha512 is not null order by expires_at desc,merchant_id limit 1) l
        on conflict(merchant_id) do nothing`;

    // Requeue only identities that still rely on externally sourced artwork
    await sql`insert into stash.merchant_enrichment_job(merchant_id,stage,state,available_at,last_completed_at)
        select id,'logo',case when needs_logo then 'pending' else 'idle' end,case when needs_logo then now() else 'infinity'::timestamptz end,case when needs_logo then null else now() end
        from jsonb_to_recordset(${sql.json(updates.map(({ id, needs_logo }) => ({ id, needs_logo })))}) as v(id text,needs_logo boolean)
        on conflict(merchant_id) do update set stage='logo',state=excluded.state,available_at=excluded.available_at,attempts=0,research_attempt=0,owner=null,lease_until=null,last_error=null,last_completed_at=excluded.last_completed_at,updated_at=now()`;

    return ids;
};

/** Keeps paid historical artwork intact when the public release covers the same hosted ID. */
const hostedLookupKey = (catalogue: MerchantCatalogue, id: string): string =>
    catalogue.channel === "public" ? `hosted-public:${id}` : `hosted:${id}`;
