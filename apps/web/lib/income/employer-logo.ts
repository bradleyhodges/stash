import "server-only";

import { getDatabase } from "@repo/database/drizzle/client";
import { queryOne, sql } from "@repo/database/drizzle/query";
import {
    employerInStash,
    employmentInStash,
    merchant_logoInStash,
    merchantInStash,
} from "@repo/database/drizzle/schema";

/** Only exposes cached artwork for an employer linked to the caller's employment. */
export async function employerLogo(user: string, employerId: string) {
    if (!employerId || employerId.length > 200) return null;
    const db = getDatabase();
    const timeout = () => AbortSignal.timeout(10_000);
    let employer: { domain: string | null; au_abn: string | null } | null;
    try {
        employer = await queryOne<{
            domain: string | null;
            au_abn: string | null;
        }>(
            db,
            sql`
            select e.domain, e.au_abn from ${employerInStash} e
            where e.id = ${employerId} and (e."user" is null or e."user" = ${user})
            and exists (select 1 from ${employmentInStash} employment
                where employment.employer = e.id and employment."user" = ${user})
            limit 1
        `,
            timeout(),
        );
    } catch {
        throw new Error("employer_access_failed");
    }
    if (!employer || (!employer.domain && !employer.au_abn)) return null;
    try {
        const logo = await queryOne<{
            merchantId: string;
            content: Buffer;
            content_type: string;
            sha512: string;
            expires_at: string;
        }>(
            db,
            sql`
            select m.id as "merchantId", logo.content, logo.content_type, logo.sha512, logo.expires_at
            from ${merchantInStash} m inner join ${merchant_logoInStash} logo on logo.merchant_id = m.id
            where logo.expires_at > now() and logo.sha512 is not null and ${
                employer.domain
                    ? sql`m.identity->>'domain' = ${employer.domain.toLowerCase()}`
                    : sql`m.identity->>'au_abn' = ${employer.au_abn}`
            }
            order by m.id limit 1
        `,
            timeout(),
        );

        return logo
            ? { ...logo, content: `\\x${logo.content.toString("hex")}` }
            : null;
    } catch {
        throw new Error("employer_logo_failed");
    }
}
