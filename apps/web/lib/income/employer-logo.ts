import "server-only";
import { createSupabaseServiceClient } from "@repo/database";

/** Only exposes cached artwork for an employer linked to the caller's employment. */
export async function employerLogo(user: string, employerId: string) {
    if (!employerId || employerId.length > 200) return null;
    const db = await createSupabaseServiceClient();
    const timeout = () => AbortSignal.timeout(10_000);
    const linked = await db
        .from("employment")
        .select("id")
        .eq("user", user)
        .eq("employer", employerId)
        .limit(1)
        .abortSignal(timeout());
    if (linked.error) throw new Error("employer_access_failed");
    if (!linked.data?.length) return null;
    const employer = await db
        .from("employer")
        .select("user,domain,au_abn")
        .eq("id", employerId)
        .abortSignal(timeout())
        .maybeSingle();
    if (employer.error) throw new Error("employer_access_failed");
    if (
        !employer.data ||
        (employer.data.user !== null && employer.data.user !== user)
    )
        return null;
    const { domain, au_abn: abn } = employer.data;
    if (!domain && !abn) return null;
    let query = db
        .from("merchant")
        .select(
            "id,merchant_logo!inner(content,content_type,sha256,expires_at)",
        )
        .gt("merchant_logo.expires_at", new Date().toISOString());
    query = domain
        ? query.eq("identity->>domain", domain.toLowerCase())
        : query.eq("identity->>au_abn", abn ?? "");
    const result = await query.order("id").limit(1).abortSignal(timeout());
    if (result.error) throw new Error("employer_logo_failed");
    const match = result.data?.[0];
    return match ? { merchantId: match.id, ...match.merchant_logo } : null;
}
