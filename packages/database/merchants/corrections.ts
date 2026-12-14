import "server-only";

import { createHash, randomUUID } from "node:crypto";
import type { TransactionIdentity } from "@repo/shared/budget-matching/types";
import { fromRedbark } from "@repo/txn-merchant";
import { DomainError } from "../query";
import { inTransaction, lockOwner, type Transaction } from "../transaction";
import { resolveBankTransactionIdentities } from "../transactions/identity";
import { isCatalogueJpeg } from "./catalogue-contracts";
import { merchantDomain, merchantWebsite } from "./identity";

const SIMILAR_BATCH_SIZE = 200;
const SEARCH_LIMIT = 10;
const MANUAL_REVIEW_LIMIT = 20;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ULID = /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/;
const HOSTED_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;
const MIN_AMOUNT_MINOR = -(2n ** 63n);
const MAX_AMOUNT_MINOR = 2n ** 63n - 1n;
const COMMON_TOKENS = new Set([
    "afterpay",
    "australia",
    "brisbane",
    "card",
    "credit",
    "debit",
    "eftpos",
    "internet",
    "limited",
    "mastercard",
    "melbourne",
    "merchant",
    "online",
    "payment",
    "paypal",
    "perth",
    "purchase",
    "retail",
    "sale",
    "shop",
    "square",
    "store",
    "stripe",
    "sydney",
    "transaction",
    "transfer",
    "unknown",
    "visa",
]);

export interface MerchantCorrectionLocation {
    latitude: number;
    longitude: number;
    label?: string | null;
}

export interface MerchantCorrectionIdentity {
    name: string;
    description?: string | null;
    domain?: string | null;
    helpUrl?: string | null;
    locality?: string | null;
    kind?: "business" | "branch" | "brand" | null;
    location?: MerchantCorrectionLocation | null;
    brandName?: string | null;
    remoteId?: string | null;
    localMerchantId?: string | null;
}

export interface MerchantCorrectionCommand extends TransactionIdentity {
    requestId: string;
    merchant: MerchantCorrectionIdentity;
    applyToSimilar: boolean;
    reviewedTransactionIds?: string[];
    reviewedTransactionVersions?: Record<string, string>;
}

export interface MerchantCorrectionSample {
    amountMinor: string | null;
    currency: string | null;
    description: string;
    merchantName: string | null;
    previousMerchantId: string | null;
}

export type PrepareMerchantContribution = (
    input: {
        requestId: string;
        ownerId: string;
        merchantId: string;
        transaction: MerchantCorrectionSample;
    },
    sql: Transaction,
) => Promise<void>;

interface CorrectionSource extends TransactionIdentity {
    description: string | null;
    amount: string | null;
    currency: string | null;
    merchant_name: string | null;
    descriptor_key: string | null;
    raw_name_key: string | null;
    direction: number | null;
    correction_id: string | null;
    corrected_manually: boolean;
    previous_merchant_id: string | null;
}

interface CorrectionPattern {
    descriptor: string;
    rawName: string | null;
    currency: string;
    direction: number;
}

interface CorrectionRecord {
    id: string;
    merchant_id: string;
    connection_id: string;
    account_id: string;
    transaction_id: string;
    similar_count: number;
    undone_at: Date | null;
}

interface CorrectionReceipt {
    merchantId: string;
    similarCount: number;
    correctionId: string;
}

interface ReviewedCandidate {
    automatic: boolean;
    version: string;
    id: string;
    description: string;
    merchantName: string | null;
    currentMerchant: string | null;
    date: string | null;
}

type LocalSuggestion = MerchantCorrectionIdentity & { merchantId: string };

/**
 * Reads the bank sample and counts safe local matches without saving or sharing it.
 *
 * @param user - The authenticated transaction owner.
 * @param identity - The complete internal transaction reference.
 * @param merchantName - The proposed merchant name used to corroborate a descriptor.
 * @returns The private source values and the number of eligible similar transactions.
 */
export const previewMerchantCorrection = async (
    user: string,
    identity: TransactionIdentity,
    merchantName?: string,
): Promise<{
    transaction: MerchantCorrectionSample;
    similarCount: number;
    activeCorrection: { id: string; requestId: string } | null;
    latestContributionRequestId: string | null;
    reviewableTransactions: ReviewedCandidate[];
}> =>
    inTransaction(async (sql) => {
        const source = await requireSource(sql, user, identity);
        const [activeCorrection] =
            source.corrected_manually && source.correction_id
                ? await sql<
                      { id: string; requestId: string }[]
                  >`select id,request_id as "requestId"
                from stash.merchant_correction where id=${source.correction_id} and owner_id=${user} and undone_at is null`
                : [];
        // An undo only affects the local decision. Keep its report accessible across account relinks
        const [latest] = await sql<{ request_id: string }[]>`
            select c.request_id from stash.merchant_correction c
            join stash.merchant_contribution_outbox o on o.id=c.request_id and o.owner_id=c.owner_id
            cross join lateral stash.resolve_bank_transaction(c.owner_id,c.connection_id,c.account_id,c.transaction_id) r
            where c.owner_id=${user} and r.connection_id=${source.connectionId}
                and r.account_id=${source.accountId} and r.transaction_id=${source.transactionId}
            order by c.created_at desc,c.id desc limit 1`;

        const pattern = correctionPattern(source, merchantName);
        // Preview only corrections the caller can apply and only the selected account
        const automatic =
            pattern && !(await activePattern(sql, source, pattern))
                ? pattern
                : null;
        const [count] = automatic
            ? await sql<{ total: number }[]>`select count(*)::int as total
            from stash.redbark_transaction t where ${similarPredicate(sql, source, automatic)}`
            : [];
        const signature = correctionSignature(source);
        const reviewableTransactions = signature
            ? await sql<ReviewedCandidate[]>`select t.id,
            ${reviewVersion(sql)} as version,
            ${automatic ? sql`(${automaticMatchPredicate(sql, automatic)})` : sql`false`} as automatic,
            t.description,t.merchant_name as "merchantName",m.identity->>'brand' as "currentMerchant",t.date
            from stash.redbark_transaction t left join stash.merchant m on m.id=t.merchant_id
            where ${accountMatchPredicate(sql, source, signature)}
            order by automatic,t.date desc nulls last,t.id limit ${MANUAL_REVIEW_LIMIT}`
            : [];

        return {
            transaction: sample(source),
            similarCount: count?.total ?? 0,
            activeCorrection: activeCorrection ?? null,
            latestContributionRequestId: latest?.request_id ?? null,
            reviewableTransactions,
        };
    }, "repeatable read");

/** Check the owner and canonical transaction before returning a previously committed result. */
const findCorrectionRequest = async (
    sql: Transaction,
    user: string,
    source: TransactionIdentity,
    requestId: string,
): Promise<CorrectionReceipt | null> => {
    const [previousRequest] = await sql<CorrectionRecord[]>`
    select id,merchant_id,connection_id,account_id,transaction_id,similar_count,undone_at
    from stash.merchant_correction where owner_id=${user} and request_id=${requestId}`;
    if (!previousRequest) return null;

    const [original] = await resolveBankTransactionIdentities(sql, user, [
        {
            connectionId: previousRequest.connection_id,
            accountId: previousRequest.account_id,
            transactionId: previousRequest.transaction_id,
        },
    ]);
    if (
        original?.connectionId !== source.connectionId ||
        original.accountId !== source.accountId ||
        original.transactionId !== source.transactionId ||
        previousRequest.undone_at
    )
        throw new DomainError(
            "This correction request has already been used",
            409,
        );

    return {
        merchantId: previousRequest.merchant_id,
        similarCount: previousRequest.similar_count,
        correctionId: previousRequest.id,
    };
};

/** Confirm eligibility and recover a lost response before looking up mutable catalogue data. */
export const readMerchantCorrectionRequest = async (
    user: string,
    identity: TransactionIdentity,
    requestId: string,
): Promise<CorrectionReceipt | null> =>
    inTransaction(async (sql) => {
        const source = await requireSource(sql, user, identity);

        return findCorrectionRequest(sql, user, source, requireUuid(requestId));
    }, "repeatable read");

/**
 * Saves one private correction and optionally records a consented contribution in the same transaction.
 *
 * @param user - The authenticated owner and local idempotency scope.
 * @param command - The chosen outcome for the selected transaction.
 * @param prepareContribution - The caller's optional consent validator and outbox writer.
 * @returns Stable correction and merchant IDs and the number of similar rows updated immediately.
 */
export const saveMerchantCorrection = async (
    user: string,
    command: MerchantCorrectionCommand,
    prepareContribution?: PrepareMerchantContribution,
): Promise<CorrectionReceipt> =>
    inTransaction(async (sql) => {
        const requestId = requireUuid(command.requestId);

        // Reconcile bank aliases and serialize local changes under the same owner lock as sync
        await lockOwner(sql, user);
        const source = await requireSource(sql, user, command, true);
        const previous = await findCorrectionRequest(
            sql,
            user,
            source,
            requestId,
        );
        if (previous) return previous;

        // Reuse only a locally owned identity. Keep hosted identity mapping private to this owner
        const merchant = await materializeMerchant(sql, user, command.merchant);
        const candidate = command.applyToSimilar
            ? correctionPattern(source, merchant.name)
            : null;
        const pattern =
            candidate && !(await activePattern(sql, source, candidate))
                ? candidate
                : null;
        const [correction] = await sql<{ id: string }[]>`
            insert into stash.merchant_correction
                (owner_id,request_id,merchant_id,connection_id,account_id,transaction_id,
                    previous_correction_id,descriptor_key,raw_name_key,currency,direction,needs_backfill)
            values (${user},${requestId},${merchant.id},${source.connectionId},${source.accountId},
                ${source.transactionId},${source.corrected_manually ? source.correction_id : null},
                ${pattern?.descriptor ?? null},${pattern?.rawName ?? null},${pattern?.currency ?? null},
                ${pattern?.direction ?? null},${pattern !== null})
            returning id`;
        if (!correction)
            throw new DomainError(
                "Unable to save the merchant correction",
                503,
            );

        // Leave bank data unchanged and give the explicit choice precedence at projection time
        await sql`update stash.redbark_transaction
            set merchant_id=${merchant.id},merchant_correction_id=${correction.id},
                merchant_correction_manual=true,merchant_rule_id=null,merchant_rule_version=null
            where user_redbark_id=${source.connectionId} and account_id=${source.accountId}
                and id=${source.transactionId}`;
        const reviewedCount = await applyReviewedCorrections(
            sql,
            source,
            correction.id,
            merchant.id,
            command.reviewedTransactionIds ?? [],
            command.reviewedTransactionVersions ?? {},
        );
        const automaticCount = pattern
            ? await applySimilarBatch(
                  sql,
                  source,
                  pattern,
                  correction.id,
                  merchant.id,
              )
            : 0;
        if (reviewedCount)
            await sql`update stash.merchant_correction set similar_count=similar_count+${reviewedCount} where id=${correction.id}`;

        // Provide authoritative bank values only to a caller that received explicit consent
        if (prepareContribution)
            await prepareContribution(
                {
                    requestId,
                    ownerId: user,
                    merchantId: merchant.id,
                    transaction: sample(source),
                },
                sql,
            );

        return {
            merchantId: merchant.id,
            similarCount: reviewedCount + automaticCount,
            correctionId: correction.id,
        };
    });

/**
 * Restores linked transactions after withdrawing a private correction.
 *
 * @param user - The authenticated owner.
 * @param correctionId - The correction whose active decisions should be undone.
 */
export const undoMerchantCorrection = async (
    user: string,
    correctionId: string,
): Promise<void> => {
    await inTransaction(async (sql) => {
        const id = requireUuid(correctionId);
        await lockOwner(sql, user);
        const [correction] = await sql<
            {
                previous_correction_id: string | null;
                undone_at: Date | null;
                connection_id: string;
                account_id: string;
                transaction_id: string;
            }[]
        >`
            select previous_correction_id,undone_at,connection_id,account_id,transaction_id
            from stash.merchant_correction
            where owner_id=${user} and id=${id} for update`;
        if (!correction)
            throw new DomainError("Merchant correction is unavailable", 404);
        if (correction.undone_at) return;

        // Stop future and queued matches before restoring the rows this decision still controls
        await sql`update stash.merchant_correction set undone_at=now(),needs_backfill=false
            where owner_id=${user} and id=${id}`;
        const [previous] = correction.previous_correction_id
            ? await sql<{ id: string; merchant_id: string }[]>`
                with recursive history as (
                    select id,merchant_id,previous_correction_id,undone_at
                    from stash.merchant_correction where owner_id=${user} and id=${correction.previous_correction_id}
                    union
                    select c.id,c.merchant_id,c.previous_correction_id,c.undone_at
                    from history h join stash.merchant_correction c on c.id=h.previous_correction_id
                    where h.undone_at is not null and c.owner_id=${user}
                )
                select id,merchant_id from history where undone_at is null`
            : [];
        const [resolved] = await resolveBankTransactionIdentities(sql, user, [
            {
                connectionId: correction.connection_id,
                accountId: correction.account_id,
                transactionId: correction.transaction_id,
            },
        ]);
        const primaryIds = [
            ...new Set([
                correction.transaction_id,
                resolved?.transactionId ?? correction.transaction_id,
            ]),
        ];

        // Only the primary transaction could have a previous manual selection to restore
        await sql`update stash.redbark_transaction t
            set merchant_id=case when t.id in ${sql(primaryIds)} then ${previous?.merchant_id ?? null} else null end,
                merchant_correction_id=case when t.id in ${sql(primaryIds)} then ${previous?.id ?? null}::uuid else null end,
                merchant_correction_manual=(t.id in ${sql(primaryIds)} and ${Boolean(previous)}),payload=t.payload
            from stash.user_redbark c
            where t.merchant_correction_id=${id} and c.id=t.user_redbark_id and c."user"=${user}`;
    });
};

/**
 * Returns local merchant identities owned by a caller, including identities awaiting hosted review.
 *
 * @param user - The authenticated owner.
 * @param query - A literal merchant-name fragment.
 * @returns A bounded list of local suggestions ordered by name.
 */
export const searchLocalMerchantCorrections = async (
    user: string,
    query: string,
): Promise<LocalSuggestion[]> => {
    const needle = query.trim();
    if (needle.length < 2 || needle.length > 100) return [];

    return inTransaction((sql) =>
        findLocalCorrections(sql, user, { query: needle }),
    );
};

/**
 * Reads a selected local identity by ID and validates its ownership.
 *
 * @param user - The authenticated owner.
 * @param merchantId - The internal ID recovered from the selected reference.
 * @returns The server-owned identity or null when unavailable.
 */
export const readLocalMerchantCorrection = async (
    user: string,
    merchantId: string,
): Promise<LocalSuggestion | null> => {
    if (!ULID.test(merchantId)) return null;

    return inTransaction(async (sql) => {
        const [merchant] = await findLocalCorrections(sql, user, {
            id: merchantId,
        });
        return merchant ?? null;
    });
};

/** Shapes full local records for search and selection using the same owner-scoped query. */
const findLocalCorrections = async (
    sql: Transaction,
    user: string,
    input: { query: string } | { id: string },
): Promise<LocalSuggestion[]> => {
    const filter =
        "id" in input
            ? sql`m.id=${input.id}`
            : sql`position(lower(${input.query}) in lower(m.merchant_name))>0`;
    const rows = await sql<
        {
            id: string;
            name: string;
            description: string | null;
            domain: string | null;
            help: string | null;
            brand_name: string | null;
            locality: string | null;
            kind: MerchantCorrectionIdentity["kind"];
            coordinates: MerchantCorrectionLocation | null;
            hosted_id: string | null;
        }[]
    >`select m.id,m.merchant_name as name,m.identity->>'description' as description,
            m.identity->>'domain' as domain,m.identity->>'help' as help,m.identity->>'brand_name' as brand_name,
            m.identity->>'locality' as locality,m.identity->>'kind' as kind,
            m.identity->'coordinates' as coordinates,l.hosted_id
            from stash.merchant_local_identity l join stash.merchant m on m.id=l.merchant_id
            where l.owner_id=${user} and ${filter}
            order by lower(m.merchant_name),m.id limit ${SEARCH_LIMIT}`;

    return rows.map((row) => ({
        merchantId: row.id,
        name: row.name,
        description: row.description,
        domain: row.domain,
        helpUrl: row.help,
        brandName: row.brand_name,
        locality: row.locality,
        kind: row.kind,
        location: row.coordinates,
        remoteId: row.hosted_id,
    }));
};

/**
 * Stores a hosted, normalized JPEG on the receipt's owner-scoped local merchant.
 *
 * @param sql - The receipt acknowledgement transaction.
 * @param input - The authenticated local merchant and verified artwork.
 */
export const saveMerchantCorrectionLogo = async (
    sql: Transaction,
    input: {
        ownerId: string;
        merchantId: string;
        bytes: Uint8Array;
        sha512: string;
    },
): Promise<void> => {
    const bytes = Buffer.from(input.bytes);
    if (
        !isCatalogueJpeg(bytes) ||
        createHash("sha512").update(bytes).digest("hex") !== input.sha512
    )
        throw new DomainError("Merchant artwork is invalid", 400);

    await sql`insert into stash.merchant_logo (merchant_id,content,content_type,domain,expires_at)
        select m.id,${bytes},'image/jpeg',m.lookup_key,'infinity'::timestamptz
        from stash.merchant_local_identity l join stash.merchant m on m.id=l.merchant_id
        where l.owner_id=${input.ownerId} and l.merchant_id=${input.merchantId}
        on conflict (merchant_id) do update set content=excluded.content,content_type=excluded.content_type,
            domain=excluded.domain,expires_at=excluded.expires_at,sha256=null,fetched_at=now()`;
};

/**
 * Associates a successfully received report with the owner's hosted merchant identity.
 *
 * @param sql - The receipt acknowledgement transaction.
 * @param input - The local identity and the hosted ID returned by the contribution API.
 */
export const linkMerchantCorrectionToHostedIdentity = async (
    sql: Transaction,
    input: { ownerId: string; merchantId: string; remoteId: string },
): Promise<void> => {
    if (!HOSTED_ID.test(input.remoteId))
        throw new DomainError("Hosted merchant identity is invalid", 400);

    // Leave an earlier canonical local identity intact when two reports resolve to the same target
    await lockOwner(sql, input.ownerId);
    await sql`update stash.merchant_local_identity m set hosted_id=${input.remoteId}
        where m.owner_id=${input.ownerId} and m.merchant_id=${input.merchantId}
            and m.hosted_id is null and not exists (
                select 1 from stash.merchant_local_identity known
                where known.owner_id=m.owner_id and known.hosted_id=${input.remoteId}
            )`;
};

/**
 * Resumes one committed similar-match operation without blocking concurrent imports.
 *
 * @param sql - The merchant job transaction.
 * @returns The number of additional transactions changed by this pass.
 */
export const applyPendingMerchantCorrections = async (
    sql: Transaction,
): Promise<number> => {
    const [pending] = await sql<
        {
            id: string;
            merchant_id: string;
            connection_id: string;
            account_id: string;
            transaction_id: string;
            descriptor_key: string;
            raw_name_key: string | null;
            currency: string;
            direction: number;
        }[]
    >`select c.id,c.merchant_id,c.connection_id,c.account_id,c.transaction_id,
            c.descriptor_key,c.raw_name_key,c.currency,c.direction
        from stash.merchant_correction c where c.needs_backfill and c.undone_at is null
        order by c.created_at,c.id limit 1 for update skip locked`;
    if (!pending) return 0;

    return applySimilarBatch(
        sql,
        {
            connectionId: pending.connection_id,
            accountId: pending.account_id,
            transactionId: pending.transaction_id,
        },
        {
            descriptor: pending.descriptor_key,
            rawName: pending.raw_name_key,
            currency: pending.currency,
            direction: pending.direction,
        },
        pending.id,
        pending.merchant_id,
    );
};

/**
 * Applies previously confirmed account-local patterns to newly imported transactions.
 *
 * @param sql - The import transaction holding the affected owners' locks.
 * @param scope - The Redbark profile, account and transaction IDs in the import page.
 */
export const applyImportedMerchantCorrections = async (
    sql: Transaction,
    scope: { sourceAccountId: string; accountId: string; ids: string[] },
): Promise<void> => {
    if (!scope.ids.length) return;

    // The imported rows already hold their provider write locks and only new unmatched rows qualify
    await sql`update stash.redbark_transaction t
        set merchant_id=c.merchant_id,merchant_correction_id=c.id,merchant_correction_manual=false,
            merchant_rule_id=null,merchant_rule_version=null
        from stash.merchant_correction c
        join stash.user_redbark link on link.id=c.connection_id and link."user"=c.owner_id
        join stash.redbark_account a on a.user_redbark_id=link.id and a.id=c.account_id
            and a."user"=c.owner_id and a.deleted_at is null
        where link.remote_id=${scope.sourceAccountId} and a.remote_id=${scope.accountId}
            and t.remote_id in ${sql(scope.ids)} and t.user_redbark_id=link.id and t.account_id=a.id
            and t.deleted_at is null and t.duplicate_of_id is null and t.merchant_correction_id is null
            and c.undone_at is null and t.status in ('posted','booked')
            and c.descriptor_key=stash.merchant_correction_label(t.description)
            and c.currency=upper(t.currency) and c.direction=sign(t.amount)
            and (c.raw_name_key is null or c.raw_name_key=stash.merchant_correction_label(t.merchant_name))
            and not exists (select 1 from stash.merchant m where m.id=t.merchant_id and m.identity is not null)`;
};

/** Reads the canonical, active bank record after ownership and alias resolution. */
const requireSource = async (
    sql: Transaction,
    user: string,
    identity: TransactionIdentity,
    lock = false,
): Promise<CorrectionSource> => {
    const [resolved] = await resolveBankTransactionIdentities(sql, user, [
        identity,
    ]);
    if (!resolved) throw new DomainError("Transaction is unavailable", 404);

    const [row] = await sql<
        CorrectionSource[]
    >`select t.user_redbark_id as "connectionId",
        t.account_id as "accountId",t.id as "transactionId",t.description,t.amount::text,upper(t.currency) as currency,
        t.merchant_name,stash.merchant_correction_label(t.description) as descriptor_key,
        stash.merchant_correction_label(t.merchant_name) as raw_name_key,sign(t.amount)::int as direction,
        t.merchant_correction_id as correction_id,t.merchant_correction_manual as corrected_manually,
        case when t.merchant_rule_id is not null and g.matching_version is not null and m.identity->>'source'='txn_merchant'
            then m.identity->>'hosted_id' end as previous_merchant_id
        from stash.redbark_transaction t
        join stash.user_redbark c on c.id=t.user_redbark_id and c."user"=${user}
        join stash.redbark_account a on a.user_redbark_id=c.id and a.id=t.account_id and a."user"=${user}
        left join stash.merchant m on m.id=t.merchant_id
        left join stash.merchant_catalogue_generation g on g.matching_version=t.merchant_rule_version
        where t.user_redbark_id=${resolved.connectionId} and t.account_id=${resolved.accountId}
            and t.id=${resolved.transactionId} and t.deleted_at is null and a.deleted_at is null
        ${lock ? sql`for update of t` : sql``}`;
    if (!row) throw new DomainError("Transaction is unavailable", 404);

    return row;
};

/** Returns exact signed minor units and only prior identities from an activated catalogue. */
const sample = (source: CorrectionSource): MerchantCorrectionSample => {
    const currency = fromRedbark(source).amount?.currency ?? null;
    const rawAmount = source.amount;
    const amount =
        rawAmount && /^-?(?:0|[1-9]\d{0,18})$/.test(rawAmount)
            ? BigInt(rawAmount)
            : null;
    const previous = source.previous_merchant_id;

    return {
        amountMinor:
            currency &&
            amount !== null &&
            amount >= MIN_AMOUNT_MINOR &&
            amount <= MAX_AMOUNT_MINOR
                ? amount.toString()
                : null,
        currency,
        description: source.description ?? "",
        merchantName: source.merchant_name,
        previousMerchantId:
            previous && HOSTED_ID.test(previous) ? previous : null,
    };
};

/** Requires a significant word beyond generic payment, processor and location tokens. */
const significantWords = (value: string): string[] =>
    (
        value
            .normalize("NFKC")
            .toLowerCase()
            .match(/\p{L}{4,}/gu) ?? []
    ).filter((word) => !COMMON_TOKENS.has(word));

/** Limits automatic matching to exact, corroborated descriptors on the seed account. */
const correctionPattern = (
    source: CorrectionSource,
    merchantName?: string,
): CorrectionPattern | null => {
    const signature = correctionSignature(source);
    if (!signature) return null;

    // Require the descriptor to contain a distinctive chosen-merchant token or the candidate to share a named bank merchant
    const words = new Set(significantWords(signature.descriptor));
    if (!words.size) return null;
    const corroborated = significantWords(merchantName ?? "").some((word) =>
        words.has(word),
    );
    const rawName = source.raw_name_key;
    if (!corroborated && (!rawName || !significantWords(rawName).length))
        return null;

    return { ...signature, rawName: corroborated ? null : rawName };
};

/** Captures the exact account-local signature used by review and automatic matching. */
const correctionSignature = (
    source: CorrectionSource,
): Omit<CorrectionPattern, "rawName"> | null => {
    const descriptor = source.descriptor_key;
    const currency = sample(source).currency;
    if (
        !descriptor ||
        descriptor.length < 4 ||
        descriptor.length > 512 ||
        !currency
    )
        return null;
    if (source.direction !== -1 && source.direction !== 1) return null;

    return { descriptor, currency, direction: source.direction };
};

/** Checks whether another local decision already controls this exact account-level signature. */
const activePattern = async (
    sql: Transaction,
    source: TransactionIdentity,
    pattern: CorrectionPattern,
): Promise<boolean> => {
    const rows = await sql`select 1 from stash.merchant_correction
        where connection_id=${source.connectionId} and account_id=${source.accountId}
            and descriptor_key=${pattern.descriptor} and currency=${pattern.currency}
            and direction=${pattern.direction} and undone_at is null limit 1`;
    return rows.length > 0;
};

/** Defines candidate rows shared by preview and application, using the account-level descriptor index. */
const similarPredicate = (
    sql: Transaction,
    source: TransactionIdentity,
    pattern: CorrectionPattern,
) =>
    sql`${accountMatchPredicate(sql, source, pattern)} and ${automaticMatchPredicate(sql, pattern)}`;

/** Restricts exact candidates to active and uncorrected entries on the seed account. */
const accountMatchPredicate = (
    sql: Transaction,
    source: TransactionIdentity,
    pattern: Omit<CorrectionPattern, "rawName">,
) => sql`t.user_redbark_id=${source.connectionId} and t.account_id=${source.accountId}
    and t.id<>${source.transactionId} and t.deleted_at is null and t.duplicate_of_id is null
    and t.merchant_correction_id is null and t.status in ('posted','booked')
    and length(stash.merchant_correction_label(t.description)) between 4 and 512
    and stash.merchant_correction_label(t.description)=${pattern.descriptor}
    and upper(t.currency)=${pattern.currency} and sign(t.amount)=${pattern.direction}
    and exists (
        select 1 from stash.redbark_account a
        where a.user_redbark_id=t.user_redbark_id and a.id=t.account_id and a.deleted_at is null
    )`;

/** Requires raw-name corroboration when needed and refuses to replace recognized merchants automatically. */
const automaticMatchPredicate = (
    sql: Transaction,
    pattern: CorrectionPattern,
) => sql`(${pattern.rawName}::text is null or
        stash.merchant_correction_label(t.merchant_name) is not distinct from ${pattern.rawName})
    and not exists (select 1 from stash.merchant m where m.id=t.merchant_id and m.identity is not null)`;

/** Bind the user's selection to the displayed bank details and effective merchant at preview time. */
const reviewVersion = (
    sql: Transaction,
) => sql`encode(sha256(convert_to(jsonb_build_array(
    t.id,t.description,t.merchant_name,t.date,t.merchant_id,m.identity->>'brand',t.amount,t.currency
)::text,'UTF8')),'hex')`;

/** Applies individual, explicitly reviewed rows still eligible under the current account signature. */
const applyReviewedCorrections = async (
    sql: Transaction,
    source: CorrectionSource,
    correctionId: string,
    merchantId: string,
    selected: string[],
    versions: Record<string, string>,
): Promise<number> => {
    if (!selected.length) return 0;
    const ids = [...new Set(selected)].sort();
    const signature = correctionSignature(source);
    if (
        !signature ||
        ids.length > MANUAL_REVIEW_LIMIT ||
        ids.some((id) => !ULID.test(id))
    )
        throw new DomainError("Review the selected transactions again", 400);

    // Do not silently redirect a transaction whose details or manual choice changed after preview
    const rows = await sql<{ id: string; version: string }[]>`with reviewed as (
        select t.id,${reviewVersion(sql)} as version from stash.redbark_transaction t
        left join stash.merchant m on m.id=t.merchant_id
        where ${accountMatchPredicate(sql, source, signature)} and t.id in ${sql(ids)}
        order by t.id for update of t
    )
    update stash.redbark_transaction t set merchant_id=${merchantId},merchant_correction_id=${correctionId},
        merchant_correction_manual=true,merchant_rule_id=null,merchant_rule_version=null
    from reviewed r where t.id=r.id and t.user_redbark_id=${source.connectionId} and t.account_id=${source.accountId}
    returning t.id,r.version`;
    if (
        rows.length !== ids.length ||
        rows.some((row) => row.version !== versions[row.id])
    )
        throw new DomainError("Review the selected transactions again", 409);

    return rows.length;
};

/** Updates only unlocked, currently eligible rows and records whether a later pass is needed. */
const applySimilarBatch = async (
    sql: Transaction,
    source: TransactionIdentity,
    pattern: CorrectionPattern,
    correctionId: string,
    merchantId: string,
): Promise<number> => {
    const predicate = similarPredicate(sql, source, pattern);
    const rows = await sql`with candidates as (
        select t.id,t.user_redbark_id,t.account_id from stash.redbark_transaction t
        where ${predicate} order by t.id limit ${SIMILAR_BATCH_SIZE} for update of t skip locked
    )
    update stash.redbark_transaction t set merchant_id=${merchantId},merchant_correction_id=${correctionId},
        merchant_correction_manual=false,merchant_rule_id=null,merchant_rule_version=null
    from candidates c where t.user_redbark_id=c.user_redbark_id and t.account_id=c.account_id and t.id=c.id
    returning t.id`;

    // Keep the operation queued when eligible rows are locked or exceed the page budget
    await sql`update stash.merchant_correction set similar_count=similar_count+${rows.length},
        needs_backfill=exists(select 1 from stash.redbark_transaction t where ${predicate})
        where id=${correctionId}`;

    return rows.length;
};

/** Reuses an owned merchant or creates a separate private identity for this report. */
const materializeMerchant = async (
    sql: Transaction,
    user: string,
    merchant: MerchantCorrectionIdentity,
): Promise<{ id: string; name: string }> => {
    if (merchant.remoteId && !HOSTED_ID.test(merchant.remoteId))
        throw new DomainError("Hosted merchant identity is invalid", 400);

    // Never reuse a merchant supplied by a different local user
    if (merchant.localMerchantId || merchant.remoteId) {
        const [known] = await sql<{ id: string; name: string }[]>`
            select m.id,m.merchant_name as name from stash.merchant_local_identity l
            join stash.merchant m on m.id=l.merchant_id
            where l.owner_id=${user} and
                (${merchant.localMerchantId ?? null}::text is not null and l.merchant_id=${merchant.localMerchantId ?? null}
                    or ${merchant.localMerchantId ?? null}::text is null and l.hosted_id=${merchant.remoteId ?? null})`;
        if (known) return known;
        if (merchant.localMerchantId)
            throw new DomainError("Merchant is unavailable", 404);
    }

    const name = merchant.name.trim();
    if (!name || name.length > 256)
        throw new DomainError("Enter a merchant name", 400);
    const coordinates = merchant.location ?? null;
    if (
        coordinates &&
        (!Number.isFinite(coordinates.latitude) ||
            Math.abs(coordinates.latitude) > 90 ||
            !Number.isFinite(coordinates.longitude) ||
            Math.abs(coordinates.longitude) > 180)
    )
        throw new DomainError("Merchant coordinates are invalid", 400);

    // Store only display-safe URL metadata. The address is never fetched by this operation
    const identity = {
        brand: name,
        locality: merchant.locality?.trim().slice(0, 256) || null,
        kind: merchant.kind ?? null,
        brand_name: merchant.brandName?.trim().slice(0, 256) || null,
        domain: merchantDomain(merchant.domain),
        help: merchantWebsite(merchant.helpUrl),
        description: merchant.description?.trim().slice(0, 2000) || null,
        coordinates: coordinates
            ? {
                  latitude: coordinates.latitude,
                  longitude: coordinates.longitude,
                  label: coordinates.label?.trim().slice(0, 256) || null,
              }
            : null,
        source: "local_correction",
    };
    const [entry] = await sql<{ id: string }[]>`insert into stash.merchant
        (lookup_key,merchant_name,descriptor,identity,identified_at)
        values (${`local:${randomUUID()}`},${name},${name},${sql.json(identity)},now()) returning id`;
    if (!entry) throw new DomainError("Unable to save the merchant", 503);

    await sql`insert into stash.merchant_local_identity (owner_id,merchant_id,hosted_id)
        values (${user},${entry.id},${merchant.remoteId ?? null})`;

    // Copy already-verified artwork only from the active release and scope the copy to this private identity
    if (
        merchant.remoteId &&
        process.env.STASH_MERCHANT_CATALOGUE_ENABLED === "true"
    )
        await sql`with active as (
            select channel,merchants from stash.merchant_catalogue_snapshot
            where channel='public' or access_until>now()
            order by channel='pro' desc limit 1
        )
        insert into stash.merchant_logo (merchant_id,content,content_type,domain,expires_at)
        select m.id,logo.content,'image/jpeg',m.lookup_key,'infinity'::timestamptz
        from active s cross join lateral jsonb_array_elements(s.merchants) item
        join stash.merchant_catalogue_logo logo on logo.sha256=item->>'logoSha256'
        join stash.merchant_catalogue_logo_reference r on r.sha256=logo.sha256
        join stash.merchant m on m.id=${entry.id}
        where item->>'id'=${merchant.remoteId} and r.channel=s.channel
        on conflict (merchant_id) do nothing`;

    return { id: entry.id, name };
};

/** Rejects malformed idempotency and correction identifiers before use in SQL. */
const requireUuid = (value: string): string => {
    if (!UUID.test(value))
        throw new DomainError("Invalid correction identifier", 400);
    return value.toLowerCase();
};
