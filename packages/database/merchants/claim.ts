import "server-only";

import type { MerchantCommand } from "@repo/shared/merchants/schemas";
import { acceptedCatalogueVersions } from "@repo/txn-merchant";
import type { Transaction } from "../transaction";
import type { Json } from "../types/supabase";
import { resolveMerchantCatalogue } from "./rules";

type ClaimedMerchant = {
    id: string;
    name: string | null;
    descriptor: string;
    country: string | null;
    identity: Json;
    stage: string;
    attempts: number;
    researchAttempt: number;
};

/**
 * Performs bounded housekeeping and claims one eligible merchant job.
 *
 * @param sql - The transaction that locks and leases the queue row.
 * @param owner - The worker that will hold the lease.
 * @param c - The claim command and its stage filters.
 *
 * @returns The leased merchant and its workflow state, or null if no job is ready.
 */
export const claimMerchant = async (
    sql: Transaction,
    owner: string,
    c: Extract<MerchantCommand, { action: "claim" }>,
): Promise<ClaimedMerchant | null> => {
    const catalogue = await resolveMerchantCatalogue(sql);
    const versions = sql(acceptedCatalogueVersions(catalogue.version));

    // Reopen due work and remove expired artwork in limited batches
    await sql`update stash.merchant_enrichment_job set state='pending',stage='identify',research_attempt=0,attempts=0,owner=null,lease_until=null,updated_at=now() where merchant_id in (select q.merchant_id from stash.merchant_enrichment_job q join stash.merchant x on x.id=q.merchant_id where x.identity is null and q.state='idle' and q.available_at<=now() order by q.available_at limit 500 for update of q skip locked)`;
    await sql`delete from stash.merchant_logo where merchant_id in (select merchant_id from stash.merchant_logo where expires_at<=now() limit 500)`;
    await sql`update stash.merchant_enrichment_job set stage='logo',state='pending',attempts=0,available_at=now() where merchant_id in (select q.merchant_id from stash.merchant_enrichment_job q join stash.merchant x on x.id=q.merchant_id where x.identity is not null and q.state='idle' and q.available_at<=now() and not exists(select 1 from stash.merchant_logo l where l.merchant_id=x.id and l.expires_at>now()) order by q.available_at limit 500 for update of q skip locked)`;

    // Skip locked, paused or unmatched jobs before leasing the next candidate
    const [job] = await sql<
        {
            merchant_id: string;
            stage: string;
            attempts: number;
            research_attempt: number;
        }[]
    >`select q.merchant_id,q.stage,q.attempts,q.research_attempt from stash.merchant_enrichment_job q join stash.merchant x on x.id=q.merchant_id where (q.state='pending' or (q.state='processing' and q.lease_until<now())) and q.available_at<=now() and (not ${c.skip_logos} or q.stage<>'logo') and (not ${c.only_logos} or q.stage='logo') and (not ${c.only_named} or x.merchant_name is not null)
        and not exists(select 1 from stash.merchant_enrichment_job paused where paused.stage=q.stage and paused.last_error='provider_insufficient_quota' and paused.available_at>now())
        and exists(select 1 from stash.redbark_transaction t where t.merchant_id=x.id and t.deleted_at is null
            and t.merchant_correction_id is null)
        and not exists(select 1 from stash.redbark_transaction t where t.merchant_id=x.id and t.deleted_at is null
            and t.merchant_correction_id is null
            and (t.merchant_rule_version is null or t.merchant_rule_version not in ${versions})
            and not (q.stage='logo' and ${catalogue.channel !== "pro"} and t.merchant_rule_id is not null
                and exists (select 1 from stash.merchant_catalogue_generation g
                    where g.matching_version=t.merchant_rule_version and g.channel='pro')))
        and (x.identity->>'source' is distinct from 'txn_merchant' or (q.stage='logo' and x.identity->>'domain' is not null))
        order by case q.stage when 'logo' then 0 when 'fallback' then 1 else 2 end,(x.merchant_name is null),q.available_at,q.merchant_id for update of q skip locked limit 1`;
    if (!job) return null;

    // Record the lease before reading the sanitized merchant description for the worker
    await sql`update stash.merchant_enrichment_job set state='processing',owner=${owner},lease_until=now()+interval '4 minutes',last_attempted_at=now(),updated_at=now() where merchant_id=${job.merchant_id}`;
    const [m] = await sql<
        {
            id: string;
            name: string | null;
            descriptor: string;
            country: string | null;
            identity: Json;
        }[]
    >`select m.id,m.merchant_name as name,
        coalesce((select nullif(stash.merchant_safe_label(t.description),'') from stash.redbark_transaction t where t.merchant_id=m.id and t.deleted_at is null order by t.user_redbark_id,t.account_id,t.id limit 1),m.descriptor) as descriptor,
        m.country_code as country,m.identity from stash.merchant m where m.id=${job.merchant_id}`;

    return {
        ...m,
        stage: job.stage,
        attempts: job.attempts,
        researchAttempt: job.research_attempt,
    };
};

/**
 * Requeues incomplete merchants for backfill while leaving leased jobs in progress.
 *
 * @param sql - The transaction applying the queue update.
 *
 * @returns True after eligible jobs have been reset.
 */
export const prepareBackfill = async (sql: Transaction): Promise<boolean> => {
    await sql`update stash.merchant_enrichment_job q set state='pending',stage=case when x.identity is null then 'identify' else 'logo' end,available_at=now(),attempts=0,research_attempt=0,last_error=null from stash.merchant x where x.id=q.merchant_id and q.state<>'processing' and (x.identity is null or not exists(select 1 from stash.merchant_logo l where l.merchant_id=x.id and l.expires_at>now()))`;

    return true;
};
