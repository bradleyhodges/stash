import { readMerchantContributionsEnabled } from "@repo/database/instance-config";
import { searchLocalMerchantCatalogue } from "@repo/database/merchants/catalogue";
import {
    cancelMerchantContribution,
    enqueueMerchantContribution,
    geocodeMerchantContribution,
    type MerchantContributionReport,
    readMerchantContributionStatus,
    searchMerchantContributions,
    withdrawMerchantContribution,
} from "@repo/database/merchants/contributions";
import {
    type MerchantCorrectionIdentity,
    previewMerchantCorrection,
    readLocalMerchantCorrection,
    readMerchantCorrectionRequest,
    saveMerchantCorrection,
    saveMerchantCorrectionLogo,
    searchLocalMerchantCorrections,
    undoMerchantCorrection,
} from "@repo/database/merchants/corrections";
import { DomainError } from "@repo/database/query";
import {
    fromPublicId,
    IdentifierError,
    toPublicId,
} from "@repo/shared/records/identifiers";
import { type NextRequest, NextResponse } from "next/server";
import { CSRF_COOKIE_NAME, PORTAL_CSRF_HEADER } from "@/lib/auth/csrf-token";
import {
    type CorrectionSearchResult,
    MERCHANT_HOSTED_SEARCH_MIN_LENGTH,
    MERCHANT_LOGO_MAX_BYTES,
    type MerchantCorrectionCommand,
    merchantCorrectionCommand,
} from "@/lib/transactions/merchant-correction";
import {
    checkCorrectionConsent,
    correctionExample,
    correctionIdentity,
    correctionMerchant,
    normalizeMerchantLogo,
} from "@/lib/transactions/merchant-correction-server";
import {
    readWealthJson,
    validConfiguredWealthOrigin,
    validWealthCsrf,
    WealthAccessError,
} from "@/lib/wealth/security";
import { reportWealthFailure, requireWealthUser } from "@/lib/wealth/server";

export const runtime = "nodejs";

const PRIVATE_HEADERS = {
    "Cache-Control": "private, no-store",
    Vary: "Cookie",
};
const MAX_BODY_BYTES = 4 * Math.ceil(MERCHANT_LOGO_MAX_BYTES / 3) + 16_384;

/** Authorize each command locally and keep the selected transaction out of any search request. */
export const POST = async (request: NextRequest): Promise<NextResponse> => {
    try {
        const user = await requireWealthUser();
        if (
            !(await validConfiguredWealthOrigin(request)) ||
            !validWealthCsrf(
                request.cookies.get(CSRF_COOKIE_NAME)?.value,
                request.headers.get(PORTAL_CSRF_HEADER),
            )
        )
            return reply({ error: "Reload the page and try again." }, 403);

        // Limit the body before parsing the optional image attachment
        const parsed = merchantCorrectionCommand.safeParse(
            await readWealthJson(request, MAX_BODY_BYTES),
        );
        if (!parsed.success)
            return reply(
                { error: "Check the merchant details and try again." },
                400,
            );

        // Recheck the instance setting even when an open dialog holds an earlier consent preview
        const command = parsed.data;
        if (command.action === "apply")
            return reply(await apply(user, command, request.signal));

        const sharing = await readMerchantContributionsEnabled();

        switch (command.action) {
            case "search":
                return reply(
                    await search(user, command.query, sharing, request.signal),
                );
            case "place": {
                if (!sharing)
                    throw new WealthAccessError(
                        "Place search is unavailable on this instance.",
                        503,
                    );
                const places = await geocodeMerchantContribution(
                    command.query,
                    request.signal,
                );

                return reply({ places });
            }
            case "preview": {
                const identity = correctionIdentity(command);
                const {
                    transaction,
                    similarCount,
                    activeCorrection,
                    latestContributionRequestId,
                    reviewableTransactions,
                } = await previewMerchantCorrection(
                    user,
                    identity,
                    command.merchantName,
                );

                return reply({
                    similarCount,
                    sharingAvailable: sharing,
                    example: sharing
                        ? correctionExample(transaction, user, identity)
                        : null,
                    activeCorrection,
                    latestContributionRequestId,
                    reviewableTransactions: reviewableTransactions.map(
                        (transaction) => ({
                            ...transaction,
                            id: toPublicId("txn", transaction.id),
                        }),
                    ),
                });
            }
            case "undo":
                await undoMerchantCorrection(user, command.correctionId);

                return reply({ success: true });
            case "status":
                return reply(
                    await readMerchantContributionStatus(
                        user,
                        command.requestId,
                    ),
                );
            case "cancel":
            case "withdraw": {
                const manage =
                    command.action === "cancel"
                        ? cancelMerchantContribution
                        : withdrawMerchantContribution;
                const success = await manage(user, command.requestId);
                if (!success)
                    return reply(
                        {
                            error: "The contribution status changed. Check its current status and try again.",
                        },
                        409,
                    );

                return reply({ success: true });
            }
        }
    } catch (error) {
        if (error instanceof WealthAccessError || error instanceof DomainError)
            return reply({ error: error.message }, error.status);
        if (error instanceof IdentifierError)
            return reply({ error: error.message }, 400);

        reportWealthFailure("merchant_correction_request", error);

        return reply(
            {
                error: "Merchant matching is temporarily unavailable. Try again.",
            },
            503,
        );
    }
};

/** Prevent private previews, search results and receipts from entering HTTP caches. */
const reply = (data: unknown, status = 200): NextResponse =>
    NextResponse.json(data, { status, headers: PRIVATE_HEADERS });

/** Compare the display identity of a bundled rule with its published replacement. */
const catalogueIdentity = (
    entry: Pick<CorrectionSearchResult, "name" | "domain" | "locality">,
): string =>
    JSON.stringify(
        [entry.name, entry.domain, entry.locality].map((text) =>
            text?.trim().toLowerCase(),
        ),
    );

/** Return owner-owned records and deduplicated catalogue results, even during a hosted outage. */
const search = async (
    user: string,
    query: string,
    sharing: boolean,
    signal: AbortSignal,
): Promise<{
    merchants: CorrectionSearchResult[];
    communityUnavailable: boolean;
}> => {
    const [own, cached, hosted] = await Promise.allSettled([
        searchLocalMerchantCorrections(user, query),
        searchLocalMerchantCatalogue({ query }),
        sharing && query.length >= MERCHANT_HOSTED_SEARCH_MIN_LENGTH
            ? searchMerchantContributions({ query }, signal)
            : Promise.resolve([]),
    ]);
    if (
        own.status === "rejected" &&
        cached.status === "rejected" &&
        hosted.status === "rejected"
    )
        throw new WealthAccessError(
            "Merchant search is temporarily unavailable.",
            503,
        );

    // Show the local record first when it is already linked to a result from the catalogue
    const known = new Set<string>();
    const merchants: CorrectionSearchResult[] = [];
    if (own.status === "fulfilled")
        for (const entry of own.value) {
            if (entry.remoteId) known.add(entry.remoteId);
            merchants.push({
                source: "local",
                id: toPublicId("merchant", entry.merchantId),
                name: entry.name,
                kind: entry.kind ?? (entry.brandName ? "branch" : "business"),
                brandName: entry.brandName ?? undefined,
                locality: entry.locality ?? entry.location?.label ?? undefined,
                domain: entry.domain ?? undefined,
                remoteId: entry.remoteId ?? undefined,
            });
        }
    // Bundled rules use legacy IDs. Hide only exact fallback copies of published locations,
    // preserving distinct hosted records, private corrections and offline results
    const published = new Set<string>();
    for (const result of [hosted, cached]) {
        if (result.status !== "fulfilled") continue;
        for (const entry of result.value) {
            if (entry.domain && entry.kind !== "brand") {
                const identity = catalogueIdentity(entry);
                if ("localOnly" in entry && entry.localOnly) {
                    if (published.has(identity)) continue;
                } else if (!entry.pending) published.add(identity);
            }
            // A linked brand still needs its canonical ID when selecting a parent for a new branch
            if (known.has(entry.id)) {
                if (
                    entry.kind === "brand" &&
                    !("localOnly" in entry && entry.localOnly)
                ) {
                    const local = merchants.findIndex(
                        (item) =>
                            item.source === "local" &&
                            item.remoteId === entry.id,
                    );
                    if (local >= 0)
                        merchants[local] = { ...entry, source: "community" };
                }
                continue;
            }
            known.add(entry.id);
            merchants.push({ ...entry, source: "community" });
        }
    }

    return {
        merchants: merchants.slice(0, 24),
        communityUnavailable: hosted.status === "rejected",
    };
};

/** Save the local match and any consented contribution in the same database transaction. */
const apply = async (
    user: string,
    command: Extract<MerchantCorrectionCommand, { action: "apply" }>,
    signal: AbortSignal,
): Promise<{
    correctionId: string;
    similarCount: number;
    contributionQueued: boolean;
    requestId: string;
}> => {
    const { target, consent, logo, requestId } = command;
    const identity = correctionIdentity(command);

    // Replaying an authorised receipt neither reopens consent nor contacts the hosted service
    const previous = await readMerchantCorrectionRequest(
        user,
        identity,
        requestId,
    );
    if (previous) return correctionResponse(user, requestId, previous);

    const sharing = await readMerchantContributionsEnabled();
    const isReport = target.source === "new";
    if (isReport && !consent)
        throw new WealthAccessError(
            "Review and consent to the transaction example before submitting a report.",
        );
    if (consent && !sharing)
        throw new WealthAccessError(
            "Merchant contributions are unavailable on this instance.",
            503,
        );
    if (
        !isReport &&
        (logo ||
            command.applyToSimilar ||
            command.reviewedTransactionIds?.length)
    )
        throw new WealthAccessError(
            "An existing merchant selection only updates this transaction.",
        );

    const { merchant, reportTarget } = await resolveTarget(
        user,
        target,
        sharing,
        signal,
    );
    if (consent && !reportTarget)
        throw new WealthAccessError(
            "This merchant cannot receive a shared transaction example yet.",
        );
    const file = logo ? await normalizeMerchantLogo(logo) : undefined;
    const correction = await saveMerchantCorrection(
        user,
        {
            ...identity,
            requestId,
            merchant,
            applyToSimilar: command.applyToSimilar,
            reviewedTransactionVersions: Object.fromEntries(
                Object.entries(command.reviewedTransactionVersions ?? {}).map(
                    ([id, version]) => [fromPublicId("txn", id), version],
                ),
            ),
            reviewedTransactionIds: command.reviewedTransactionIds?.map((id) =>
                fromPublicId("txn", id),
            ),
        },
        consent && reportTarget
            ? async ({ transaction, merchantId }, sql) => {
                  // Recheck the authorized example under the correction transaction's source lock
                  const { previousMerchantId, ...example } =
                      checkCorrectionConsent(
                          correctionExample(transaction, user, identity),
                          consent.preview,
                      );
                  const unchanged =
                      "id" in reportTarget &&
                      previousMerchantId === reportTarget.id;
                  if (file)
                      await saveMerchantCorrectionLogo(sql, {
                          ownerId: user,
                          merchantId,
                          bytes: file.bytes,
                          sha512: file.sha512,
                      });

                  await enqueueMerchantContribution(sql, {
                      ownerId: user,
                      localMerchantId: merchantId,
                      report: {
                          idempotencyKey: requestId,
                          consentVersion: consent.version,
                          example,
                          target: reportTarget,
                          previousMerchantId:
                              !unchanged && previousMerchantId
                                  ? previousMerchantId
                                  : undefined,
                      },
                      file,
                  });
              }
            : undefined,
    );

    return correctionResponse(user, requestId, correction);
};

/** Use the same saved outcome for the original request and any authorised retry. */
const correctionResponse = async (
    user: string,
    requestId: string,
    correction: Awaited<ReturnType<typeof saveMerchantCorrection>>,
) => {
    const contribution = await readMerchantContributionStatus(user, requestId);

    return {
        correctionId: correction.correctionId,
        similarCount: correction.similarCount,
        contributionQueued: Boolean(contribution),
        requestId,
    };
};

/** Resolve the selected target on the server so editable labels cannot identify another merchant. */
const resolveTarget = async (
    user: string,
    selected: Extract<MerchantCorrectionCommand, { action: "apply" }>["target"],
    sharing: boolean,
    signal: AbortSignal,
): Promise<{
    merchant: MerchantCorrectionIdentity;
    reportTarget?: MerchantContributionReport["target"];
}> => {
    if (selected.source === "new") {
        const { location, ...merchant } = selected.report;
        const parent = merchant.brandId
            ? await readCatalogueMerchant(merchant.brandId, sharing, signal)
            : undefined;
        if (merchant.brandId && (parent?.kind !== "brand" || parent.localOnly))
            throw new WealthAccessError(
                "The parent brand could not be found. Search again to continue.",
                404,
            );

        return {
            merchant: correctionMerchant({
                ...selected.report,
                brandName: parent?.name ?? merchant.brandName,
            }),
            reportTarget: {
                ...merchant,
                location: location
                    ? { lat: location.lat, lng: location.lng }
                    : undefined,
            },
        };
    }
    if (selected.source === "local") {
        const id = fromPublicId("merchant", selected.id);
        const local = await readLocalMerchantCorrection(user, id);
        if (!local)
            throw new WealthAccessError(
                "This saved merchant could not be found.",
                404,
            );

        return {
            merchant: { ...local, localMerchantId: id },
            reportTarget: local.remoteId ? { id: local.remoteId } : undefined,
        };
    }

    // A cached catalogue result is enough to correct a transaction while community search is unavailable
    const id = selected.id;
    const entry = await readCatalogueMerchant(id, sharing, signal);
    if (!entry)
        throw new WealthAccessError(
            "This merchant could not be found. Search again to continue.",
            404,
        );

    if (entry.localOnly)
        return { merchant: correctionMerchant({ ...entry, id: undefined }) };

    return { merchant: correctionMerchant(entry), reportTarget: { id } };
};

/** Prefer a verified cached identity and consult hosted search only when needed. */
const readCatalogueMerchant = async (
    id: string,
    sharing: boolean,
    signal: AbortSignal,
): Promise<
    Awaited<ReturnType<typeof searchLocalMerchantCatalogue>>[number] | undefined
> => {
    const [cached] = await searchLocalMerchantCatalogue({ id }, 1);
    if (cached || !sharing) return cached;

    const entries = await searchMerchantContributions({ id }, signal);

    return entries.find((entry) => entry.id === id);
};
