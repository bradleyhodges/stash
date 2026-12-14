import "server-only";

import { createHash, randomUUID } from "node:crypto";
import type { z } from "zod";
import { inTransaction, lockOwner, type Transaction } from "../transaction";
import {
    MERCHANT_LOGO_INPUT_LIMIT,
    type MerchantContributionReport,
    merchantContributionReport,
    merchantContributionResponse,
} from "./community-contracts";
import {
    MerchantRemoteError,
    merchantRequest,
    readMerchantJson,
} from "./community-transport";
import {
    linkMerchantCorrectionToHostedIdentity,
    saveMerchantCorrectionLogo,
} from "./corrections";

export type {
    MerchantContributionReport,
    MerchantPlaceResult,
    MerchantSearchResult,
} from "./community-contracts";

export {
    geocodeMerchantContribution,
    searchMerchantContributions,
} from "./community-transport";

const FILE_CHUNK_BYTES = 512 * 1024;
const FILE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_ATTEMPTS = 16;

type JobInput = {
    ownerId: string;
    localMerchantId: string;
    report: MerchantContributionReport;
    file?: { bytes: Uint8Array; mediaType: string };
};

type ContributionState =
    | "queued"
    | "sending"
    | "sent"
    | "failed"
    | "cancelled"
    | "withdrawn";
type Operation = "submit" | "withdraw";

export type MerchantContributionStatus = {
    id: string;
    state: ContributionState;
    operation: Operation;
    attempts: number;
    errorCode: string | null;
    canWithdraw: boolean;
};

type JobClaim = {
    id: string;
    owner_id: string;
    local_merchant_id: string;
    operation: Operation;
    report_ciphertext: string | null;
    file_ciphertext: string[] | null;
    file_type: string | null;
    receipt_ciphertext: string | null;
    attempts: number;
};

type Receipt = z.infer<typeof merchantContributionResponse>;

/** Enqueues an explicitly consented sample in the same transaction as its local correction. */
export const enqueueMerchantContribution = async (
    sql: Transaction,
    input: JobInput,
): Promise<void> => {
    // Validate the exact outbound payload before encrypting it with the instance key
    const report = merchantContributionReport.parse(input.report);
    const file = input.file;
    if (
        file &&
        (!FILE_TYPES.has(file.mediaType) ||
            file.bytes.byteLength === 0 ||
            file.bytes.byteLength > MERCHANT_LOGO_INPUT_LIMIT)
    )
        throw new Error("Unsupported merchant logo upload");

    const { encrypt } = await import("@repo/crypto");
    const ciphertext = encrypt(JSON.stringify(report));
    const chunks: string[] = [];

    // Seal bounded chunks so large images stay within the existing encryption envelope limit
    if (file) {
        for (
            let offset = 0;
            offset < file.bytes.byteLength;
            offset += FILE_CHUNK_BYTES
        ) {
            const chunk = file.bytes.subarray(
                offset,
                offset + FILE_CHUNK_BYTES,
            );
            chunks.push(encrypt(Buffer.from(chunk).toString("base64")));
        }
    }

    await sql`insert into stash.merchant_contribution_outbox
        (id, owner_id, local_merchant_id, report_ciphertext, file_ciphertext, file_type)
        values (${report.idempotencyKey}, ${input.ownerId}, ${input.localMerchantId}, ${ciphertext},
            ${chunks.length ? chunks : null}, ${file?.mediaType ?? null})
        on conflict (id) do nothing`;
};

/** Reads delivery status without returning the report, credentials, or withdrawal receipt. */
export const readMerchantContributionStatus = async (
    ownerId: string,
    requestId: string,
): Promise<MerchantContributionStatus | null> =>
    inTransaction(async (sql) => {
        const [row] = await sql<
            MerchantContributionStatus[]
        >`select id, state, operation, attempts, error_code as "errorCode",
            receipt_ciphertext is not null and state in ('sent','failed') as "canWithdraw"
        from stash.merchant_contribution_outbox where id = ${requestId} and owner_id = ${ownerId}`;

        return row ?? null;
    });

/** Cancels an undispatched contribution, leaving its local correction available. */
export const cancelMerchantContribution = async (
    ownerId: string,
    requestId: string,
): Promise<boolean> =>
    inTransaction(async (sql) => {
        const rows = await sql`update stash.merchant_contribution_outbox
            set state = 'cancelled', updated_at = now(), report_ciphertext = null, file_ciphertext = null, file_type = null
            where id = ${requestId} and owner_id = ${ownerId} and state = 'queued' and operation = 'submit' and attempts = 0
            returning id`;

        return rows.length > 0;
    });

/** Schedules withdrawal using the opaque receipt for this owner's previously sent example. */
export const withdrawMerchantContribution = async (
    ownerId: string,
    requestId: string,
): Promise<boolean> =>
    inTransaction(async (sql) => {
        const rows = await sql`update stash.merchant_contribution_outbox
            set state = 'queued', operation = 'withdraw', available_at = now(), expires_at = now() + interval '7 days',
                attempts = 0, updated_at = now(), error_code = null
            where id = ${requestId} and owner_id = ${ownerId} and receipt_ciphertext is not null and state in ('sent', 'failed')
            returning id`;

        return rows.length > 0;
    });

/** Claims one pending operation, delivers it outside database locks, and records the result. */
export const deliverMerchantContribution = async (
    fetcher: typeof fetch,
    signal: AbortSignal,
    allowance?: () => Promise<string | null>,
): Promise<"idle" | "delivered" | "deferred" | "failed"> => {
    if (signal.aborted) return "idle";

    const lease = randomUUID();
    const claim = await claimContribution(lease);
    if (!claim) return "idle";

    try {
        // The durable request ID lets the server return the same receipt after an uncertain response
        const receipt = await sendContribution(
            claim,
            fetcher,
            signal,
            allowance,
        );
        await completeContribution(claim, lease, receipt);
        return "delivered";
    } catch (error) {
        const remote = error instanceof MerchantRemoteError ? error : null;
        const retry =
            !remote ||
            remote.status >= 500 ||
            remote.status === 429 ||
            remote.status === 408;
        const errorCode =
            remote?.status === 429
                ? "rate_limited"
                : remote && !retry
                  ? `rejected_${remote.status}`
                  : "unavailable";
        const delay =
            remote?.retryAfter ?? Math.min(43_200, 60 * 2 ** claim.attempts);

        return deferContribution(
            claim.id,
            lease,
            retry,
            Math.max(60, delay),
            errorCode,
        );
    }
};

/** Discards expired payloads and leases one operation across concurrent Core workers. */
const claimContribution = async (lease: string): Promise<JobClaim | null> =>
    inTransaction(async (sql) => {
        await sql`update stash.merchant_contribution_outbox
        set state = 'failed', lease_id = null, error_code = 'delivery_expired', updated_at = now(),
            report_ciphertext = null, file_ciphertext = null, file_type = null
        where state in ('queued', 'sending') and available_at <= now() and expires_at <= now()`;

        // Keep opaque receipts available through the hosted retention period
        await sql`update stash.merchant_contribution_outbox set receipt_ciphertext = null
        where receipt_ciphertext is not null and created_at < now() - interval '188 days'
            and state not in ('queued', 'sending')`;

        const [claim] = await sql<JobClaim[]>`with candidate as (
        select id from stash.merchant_contribution_outbox
        where state in ('queued', 'sending') and available_at <= now() and expires_at > now()
        order by available_at, id limit 1 for update skip locked
    ) update stash.merchant_contribution_outbox as report set state = 'sending', lease_id = ${lease},
        available_at = now() + interval '2 minutes', attempts = attempts + 1, updated_at = now()
        from candidate where report.id = candidate.id
        returning report.id, report.owner_id, report.local_merchant_id, report.operation,
            report.report_ciphertext, report.file_ciphertext, report.file_type, report.receipt_ciphertext, report.attempts`;

        return claim ?? null;
    });

/** Reconstructs a consented payload only for the duration of its network operation. */
const sendContribution = async (
    claim: JobClaim,
    fetcher: typeof fetch,
    signal: AbortSignal,
    allowance?: () => Promise<string | null>,
): Promise<Receipt | null> => {
    const { decrypt } = await import("@repo/crypto");

    // Withdrawal sends a receipt alone and permits recovery after an uncertain acknowledgement
    if (claim.operation === "withdraw") {
        if (!claim.receipt_ciphertext) throw new MerchantRemoteError(422);
        const response = await merchantRequest(
            "/v1/withdrawals",
            { receipt: decrypt(claim.receipt_ciphertext) },
            fetcher,
            signal,
        );
        await response.body?.cancel();
        return null;
    }

    if (!claim.report_ciphertext) throw new MerchantRemoteError(422);
    const report = merchantContributionReport.parse(
        JSON.parse(decrypt(claim.report_ciphertext)),
    );
    const form = new FormData();
    form.set("report", JSON.stringify(report));

    if (claim.file_ciphertext && claim.file_type) {
        const bytes = Buffer.concat(
            claim.file_ciphertext.map((chunk) =>
                Buffer.from(decrypt(chunk), "base64"),
            ),
        );
        form.set(
            "logo",
            new Blob([bytes], { type: claim.file_type }),
            "merchant-logo",
        );
    }

    // Resolve an opaque quota pass separately from the report and its idempotency hash
    const pass = await allowance?.();
    const response = await merchantRequest(
        "/v1/contributions",
        form,
        fetcher,
        signal,
        undefined,
        pass,
    );

    return merchantContributionResponse.parse(await readMerchantJson(response));
};

/** Commits a receipt and any canonical artwork only while this worker owns the lease. */
const completeContribution = async (
    claim: JobClaim,
    lease: string,
    result: Receipt | null,
): Promise<void> => {
    const { encrypt } = await import("@repo/crypto");
    const ciphertext = result ? encrypt(result.receipt) : null;

    await inTransaction(async (sql) => {
        // Keep owner-before-outbox lock ordering consistent with correction writes
        await lockOwner(sql, claim.owner_id);
        const updated = await sql`update stash.merchant_contribution_outbox
            set state = ${result ? "sent" : "withdrawn"}, lease_id = null, updated_at = now(), error_code = null,
                report_ciphertext = null, file_ciphertext = null, file_type = null, receipt_ciphertext = ${ciphertext}
            where id = ${claim.id} and lease_id = ${lease} returning id`;
        if (!updated.length || !result) return;

        // Keep the current effective local mapping even if a hosted alias later changes
        const identity = {
            ownerId: claim.owner_id,
            merchantId: claim.local_merchant_id,
        };
        await linkMerchantCorrectionToHostedIdentity(sql, {
            ...identity,
            remoteId: result.merchantId,
        });
        if (!result.logoBase64) return;

        const bytes = Buffer.from(result.logoBase64, "base64");
        const sha512 = createHash("sha512").update(bytes).digest("hex");
        // Roll back only optional artwork if its contents or storage fail validation
        try {
            await sql.savepoint((artwork) =>
                saveMerchantCorrectionLogo(artwork, {
                    ...identity,
                    bytes,
                    sha512,
                }),
            );
        } catch {
            // The receipt is still needed to withdraw the accepted contribution
            return;
        }
    });
};

/** Schedules a safe retry or erases the payload after a permanent rejection. */
const deferContribution = async (
    id: string,
    lease: string,
    retry: boolean,
    delay: number,
    errorCode: string,
): Promise<"deferred" | "failed"> =>
    inTransaction(async (sql) => {
        // A quota refusal precedes ingestion. Return that attempt to the retry budget,
        // while preserving the absolute expiry and any earlier uncertain deliveries
        const limited = errorCode === "rate_limited";
        const [row] = await sql<
            { state: ContributionState }[]
        >`with outcome as (
        select id, (${retry} and (${limited} or attempts < ${MAX_ATTEMPTS})
            and now() + make_interval(secs => ${delay}) < expires_at) as retry
        from stash.merchant_contribution_outbox where id = ${id} and lease_id = ${lease}
    ) update stash.merchant_contribution_outbox as report
        set state = case when outcome.retry then 'queued' else 'failed' end,
            attempts = report.attempts - case when ${limited} then 1 else 0 end,
            lease_id = null, available_at = now() + make_interval(secs => ${delay}), updated_at = now(), error_code = ${errorCode},
            report_ciphertext = case when outcome.retry then report_ciphertext end,
            file_ciphertext = case when outcome.retry then file_ciphertext end,
            file_type = case when outcome.retry then file_type end
        from outcome where report.id = outcome.id and lease_id = ${lease} returning report.state`;

        return row?.state === "failed" ? "failed" : "deferred";
    });
