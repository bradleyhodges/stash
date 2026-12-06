import "server-only";

import { createHash } from "node:crypto";
import {
    type MerchantCommand,
    type MerchantJob,
    merchantCommandSchema,
} from "@repo/shared/merchants/schemas";
import { z } from "zod/v4";
import { DomainError } from "../query";
import { inTransaction, type Transaction } from "../transaction";
import { claimMerchant, prepareBackfill } from "./claim";
import { merchantCooldowns } from "./cooldowns";
import { applyMerchantRules, merchantRulesReady } from "./rules";

/** Spread negative lookups over the next UTC calendar month without repeating paid work daily. */
export function nextMerchantRetry(now: Date, random = Math.random()) {
    const start = Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1),
        end = Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 2, 1);

    return new Date(
        start +
            Math.floor(
                (end - start) * Math.min(0.999999999, Math.max(0, random)),
            ),
    ).toISOString();
}
export async function merchantInTransaction(
    sql: Transaction,
    owner: string,
    c: MerchantCommand,
): Promise<unknown> {
    if (c.action === "match_rules") return applyMerchantRules(sql, c.limit);
    if (c.action === "claim") return claimMerchant(sql, owner, c);
    if (c.action === "prepare_backfill") return prepareBackfill(sql);
    if (c.action === "cooldowns") return merchantCooldowns(sql);
    // Ingestion locks merchant before job; keep the same order.
    const [merchant] = await sql<
        { identity: { source?: string; icon_source?: string } | null }[]
    >`select identity from stash.merchant where id=${c.id} for update`;
    const [job] = await sql<
        MerchantJob[]
    >`select stage,attempts,research_attempt from stash.merchant_enrichment_job where merchant_id=${c.id} and state='processing' and owner=${owner} and lease_until>clock_timestamp() for update`;
    if (!job) throw new DomainError("lease_lost", 409);
    if (c.action === "reserve") {
        if (merchant?.identity?.source === "txn_merchant")
            throw new DomainError("catalogue_identity_is_authoritative", 409);

        return reserve(sql, c, job);
    }
    if (c.action === "identified") {
        if (merchant?.identity?.source === "txn_merchant")
            throw new DomainError("catalogue_identity_is_authoritative", 409);
        if (!["identify", "fallback"].includes(job.stage))
            throw new DomainError("invalid_identity");
        await sql`delete from stash.merchant_logo l using stash.merchant x where l.merchant_id=${c.id} and x.id=${c.id} and x.identity->>'domain' is distinct from ${c.identity.domain}`;
        await sql`update stash.merchant set identity=${sql.json(c.identity)},identified_at=now(),refresh_after=now()+interval '1 year' where id=${c.id}`;
        await sql`update stash.merchant_enrichment_job set stage='logo',state='pending',attempts=0,owner=null,lease_until=null,available_at=now(),last_error=null,updated_at=now() where merchant_id=${c.id}`;
    } else if (c.action === "research") {
        if (job.stage !== "identify" || job.research_attempt !== 0)
            throw new DomainError("invalid_research_pass");
        await sql`update stash.merchant_enrichment_job set research_attempt=1,state='pending',owner=null,lease_until=null,available_at=now(),updated_at=now() where merchant_id=${c.id}`;
    } else if (c.action === "fallback") {
        if (job.stage !== "identify") throw new DomainError("invalid_stage");
        await sql`update stash.merchant_enrichment_job set stage='fallback',state='pending',attempts=0,owner=null,lease_until=null,available_at=now(),updated_at=now() where merchant_id=${c.id}`;
    } else if (c.action === "logo") {
        if (merchant?.identity?.icon_source === "catalogue")
            throw new DomainError("catalogue_icon_is_authoritative", 409);
        if (job.stage !== "logo") throw new DomainError("invalid_stage");
        const bytes = Buffer.from(c.base64, "base64");
        if (
            bytes.length < 12 ||
            bytes.length > 262144 ||
            createHash("sha512").update(bytes).digest("hex") !== c.sha512
        )
            throw new DomainError("invalid_logo");
        // PostgreSQL derives the digest from the saved bytes. Clear the old checksum on replacement.
        await sql`insert into stash.merchant_logo(merchant_id,content,content_type,domain,expires_at)
            values(${c.id},${bytes},${c.content_type},${c.domain},now()+make_interval(secs=>${c.cache_seconds}))
            on conflict(merchant_id) do update set content=excluded.content,content_type=excluded.content_type,
                sha256=null,domain=excluded.domain,fetched_at=now(),expires_at=excluded.expires_at`;
        await sql`update stash.merchant_enrichment_job set state='idle',last_completed_at=now(),available_at=now()+make_interval(secs=>${Math.max(60, c.cache_seconds - Math.min(86400, c.cache_seconds / 10))}),owner=null,lease_until=null,last_error=null,updated_at=now() where merchant_id=${c.id}`;
    } else {
        if (
            c.action === "complete" &&
            job.stage === "logo" &&
            c.logo_url?.startsWith("https://cdn.brandfetch.io/domain/")
        )
            await sql`update stash.merchant set identity=jsonb_set(identity,'{logo_url}',${sql.json(c.logo_url)}) where id=${c.id} and identity is not null`;
        const idle =
            c.action === "negative" ||
            c.action === "complete" ||
            (c.action === "retry" && job.attempts >= 4);
        const delay =
            c.action === "defer"
                ? c.code === "fallback_run_limit"
                    ? 300
                    : 86400
                : Math.min(3600, 60 * 2 ** job.attempts);
        const next = idle ? nextMerchantRetry(new Date()) : null;
        await sql`update stash.merchant_enrichment_job set state=${idle ? "idle" : "pending"},available_at=coalesce(${next}::timestamptz,now()+make_interval(secs=>${delay})),attempts=attempts+${c.action === "retry" ? 1 : 0},last_completed_at=case when ${idle} then now() else last_completed_at end,last_error=${c.code ?? null},owner=null,lease_until=null,updated_at=now() where merchant_id=${c.id}`;
    }

    return true;
}
async function reserve(
    sql: Transaction,
    c: Extract<MerchantCommand, { action: "reserve" }>,
    job: MerchantJob,
) {
    if (
        (await merchantCooldowns(sql)).some(
            (entry) => entry.stage === job.stage,
        )
    )
        throw new DomainError("provider_insufficient_quota", 409);
    if (!(await merchantRulesReady(sql, c.id)))
        throw new DomainError("merchant_rules_pending", 409);
    const openai = c.provider === "openai";
    if (
        (openai && job.stage !== "identify") ||
        (!openai && job.stage !== "fallback")
    )
        throw new DomainError("invalid_reservation");
    if (!openai) {
        if (
            !(
                await sql`select id from stash.merchant where id=${c.id} and country_code is not null and identity is null`
            ).length
        )
            return false;
        await sql`insert into stash.merchant_provider_usage(provider,period,used) values('brandfetch_transaction_day',(now() at time zone 'UTC')::date,0) on conflict do nothing`;
        await sql`select used from stash.merchant_provider_usage where provider='brandfetch_transaction_day' and period=(now() at time zone 'UTC')::date for update`;
    }
    const rows =
        await sql`insert into stash.merchant_provider_usage(provider,period,used) values(${c.provider},case when ${openai} then (now() at time zone 'UTC')::date else date_trunc('month',now() at time zone 'UTC')::date end,1) on conflict(provider,period) do update set used=merchant_provider_usage.used+1 where merchant_provider_usage.used<${openai ? c.daily_cap : 100} returning used`;
    if (rows.length && !openai)
        await sql`update stash.merchant_provider_usage set used=used+1 where provider='brandfetch_transaction_day' and period=(now() at time zone 'UTC')::date`;

    return rows.length > 0;
}
export function merchantCommand(
    owner: string,
    action: string,
    data: Record<string, unknown> = {},
) {
    z.uuid().parse(owner);
    const command = merchantCommandSchema.parse({ ...data, action });

    return inTransaction((sql) => merchantInTransaction(sql, owner, command));
}
