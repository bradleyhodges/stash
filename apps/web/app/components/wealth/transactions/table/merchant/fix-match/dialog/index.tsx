"use client";

import { Button } from "@repo/design-system/components/button";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@repo/design-system/components/dialog";
import {
    IconBuildingFactory,
    IconBuildingStore,
    IconBuildingStorePin,
    IconCheck,
    IconChevronRight,
    IconPlus,
    IconSearch,
} from "@tabler/icons-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
    AnimatePresence,
    domMax,
    LazyMotion,
    type MotionProps,
    m,
} from "motion/react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import {
    type JSX,
    type RefObject,
    useEffect,
    useId,
    useRef,
    useState,
} from "react";
import { Field } from "@/app/components/wealth/forms/field";
import { useCsrf } from "@/app/context/csrf-provider";
import type {
    CorrectionSearchResult,
    MerchantContributionDelivery,
    MerchantCorrectionCommand,
    MerchantCorrectionPreview,
    MerchantCorrectionResult,
    MerchantReportDraft,
    MerchantSelection,
} from "@/lib/transactions/merchant-correction";
import { MERCHANT_SEARCH_MAX_LENGTH } from "@/lib/transactions/merchant-correction";
import type { Transaction } from "@/lib/transactions/types";
import { money } from "@/lib/wealth/format";
import { type MerchantLogoDraft, readMerchantLogo } from "./assets";
import {
    MerchantCorrectionRequestError,
    requestMerchantCorrection,
} from "./client";
import { MerchantReportForm } from "./report";
import { MerchantReview } from "./review";

type CorrectionSelection = {
    target: MerchantSelection;
    name: string;
    canShare: boolean;
};

type Step = "search" | "report" | "confirm" | "complete";

const STEP_ANIMATE_CONFIG: MotionProps = {
    initial: { scale: 0.98, opacity: 0, height: "auto" },
    animate: { scale: 1, opacity: 1, height: "auto" },
    exit: { scale: 0.98, opacity: 0, height: "auto" },
    transition: { duration: 0.1, ease: "easeInOut" },
};
const STEP_CLASSNAME = "space-y-4 px-5 py-4 sm:px-6";

/** Searches, reviews consent and persists a merchant change in one focused dialog. */
export const MerchantCorrection = ({
    transaction,
    finalFocus,
    onClose,
}: {
    transaction: Transaction;
    finalFocus: RefObject<HTMLButtonElement | null>;
    onClose: () => void;
}): JSX.Element => {
    const { csrfToken } = useCsrf();
    const router = useRouter();
    const queryClient = useQueryClient();
    const reportFormId = useId();
    const heading = useRef<HTMLHeadingElement>(null);
    const [step, setStep] = useState<Step>("search");
    const [query, setQuery] = useState("");
    const [submittedQuery, setSubmittedQuery] = useState("");
    const [draft, setDraft] = useState<MerchantReportDraft>({
        kind: "business",
        name: "",
    });
    const [logo, setLogo] = useState<MerchantLogoDraft>();
    const [selected, setSelected] = useState<CorrectionSelection>();
    const [consentToken, setConsentToken] = useState<string>();
    const [similar, setSimilar] = useState(false);
    const [reviewed, setReviewed] = useState<string[]>([]);
    const [result, setResult] = useState<MerchantCorrectionResult>();
    const [undone, setUndone] = useState(false);
    const [pending, setPending] = useState(false);
    const [error, setError] = useState("");
    const request = useRef<{ settings: string; id: string } | null>(null);
    const busy = useRef(false);
    const identity = {
        transactionId: transaction.id,
        accountId: transaction.accountId,
        connectionId: transaction.connectionId,
    };
    const sharedReport = selected?.target.source === "new";

    const search = useQuery({
        queryKey: ["merchant-correction-search", submittedQuery],
        queryFn: ({ signal }) =>
            requestMerchantCorrection<{
                merchants: CorrectionSearchResult[];
                communityUnavailable: boolean;
            }>(csrfToken, { action: "search", query: submittedQuery }, signal),
        enabled: Boolean(submittedQuery),
        gcTime: 0,
        retry: false,
        staleTime: 60_000,
    });

    const preview = useQuery({
        queryKey: ["merchant-correction-preview", identity, selected?.name],
        queryFn: ({ signal }) =>
            requestMerchantCorrection<MerchantCorrectionPreview>(
                csrfToken,
                {
                    action: "preview",
                    ...identity,
                    merchantName: selected?.name.slice(0, 160),
                },
                signal,
            ),
        enabled:
            step !== "complete" && (step !== "confirm" || Boolean(selected)),
        gcTime: 0,
        retry: false,
        staleTime: 30_000,
    });

    const exampleToken = preview.data?.example?.token;
    const share = Boolean(exampleToken && consentToken === exampleToken);
    const active = preview.data?.activeCorrection;
    const correctionId = result?.correctionId ?? active?.id;
    const contributionId = result?.requestId ?? active?.requestId;
    const lookupDelivery = Boolean(
        contributionId && (result?.contributionQueued ?? active),
    );
    const delivery = useQuery({
        queryKey: ["merchant-correction-delivery", contributionId],
        queryFn: ({ signal }) => {
            if (!contributionId) return null;

            return requestMerchantCorrection<MerchantContributionDelivery | null>(
                csrfToken,
                { action: "status", requestId: contributionId },
                signal,
            );
        },
        enabled: lookupDelivery,
        refetchInterval: (query) =>
            query.state.data &&
            ["queued", "sending"].includes(query.state.data.state)
                ? 3_000
                : false,
        retry: false,
        gcTime: 0,
    });

    /** Keep review drafts intact while moving focus to the current dialog step. */
    const openStep = (next: Step): void => {
        setStep(next);
        setError("");

        requestAnimationFrame(() => heading.current?.focus());
    };

    /** Read the matching preview only after selecting a specific target. */
    const select = (choice: CorrectionSelection): void => {
        setSelected(choice);
        setConsentToken(undefined);
        setSimilar(false);
        setReviewed([]);
        request.current = null;
        openStep("confirm");
    };

    /** Update financial views without clearing any unsaved category and note fields. */
    const refresh = (): void => {
        for (const key of [
            "transactions",
            "bill-matching",
            "budget-plan",
            "recurring",
            "income",
            "wealth",
        ])
            void queryClient.invalidateQueries({ queryKey: [key] });

        router.refresh();
    };

    /** Run one explicit mutation at a time and keep errors inside the dialog. */
    const mutate = async (operation: () => Promise<void>): Promise<void> => {
        if (busy.current) return;
        busy.current = true;
        setPending(true);
        setError("");

        try {
            await operation();
        } catch (error) {
            setError(
                error instanceof Error
                    ? error.message
                    : "The merchant could not be updated.",
            );
        } finally {
            busy.current = false;
            setPending(false);
        }
    };

    /** Submit one idempotent command and send an example only with explicit consent. */
    const apply = async (): Promise<void> => {
        if (!selected || !preview.data) return;
        const consent =
            share && preview.data.example
                ? { version: 1 as const, preview: preview.data.example.token }
                : undefined;
        if (sharedReport && !consent) return;

        // Preserve the request key on a retry of the same reviewed choices
        const settings = JSON.stringify([consent, similar, reviewed]);
        if (request.current?.settings !== settings)
            request.current = { settings, id: crypto.randomUUID() };
        const requestId = request.current.id;

        await mutate(async () => {
            let outcome: MerchantCorrectionResult;
            try {
                outcome =
                    await requestMerchantCorrection<MerchantCorrectionResult>(
                        csrfToken,
                        {
                            action: "apply",
                            ...identity,
                            requestId,
                            target: selected.target,
                            applyToSimilar: sharedReport && similar,
                            reviewedTransactionIds: sharedReport
                                ? reviewed
                                : undefined,
                            consent,
                            logo:
                                sharedReport && logo
                                    ? await readMerchantLogo(logo)
                                    : undefined,
                        },
                    );
            } catch (error) {
                if (
                    error instanceof MerchantCorrectionRequestError &&
                    error.status === 409
                ) {
                    setConsentToken(undefined);
                    void preview.refetch();
                }

                throw error;
            }

            setResult(outcome);
            setUndone(false);
            openStep("complete");
            refresh();
        });
    };

    /** Run an owner-scoped command against the saved local correction or contribution. */
    const manage = async (
        action: "undo" | "cancel" | "withdraw",
    ): Promise<void> => {
        if (!correctionId || !contributionId) return;
        const command: MerchantCorrectionCommand =
            action === "undo"
                ? { action, correctionId }
                : { action, requestId: contributionId };

        await mutate(async () => {
            await requestMerchantCorrection(csrfToken, command);
            if (action === "undo") {
                setUndone(true);
                refresh();
                return;
            }

            await delivery.refetch();
        });
    };

    const sharingEnabled = Boolean(
        preview.data?.sharingAvailable &&
            selected?.canShare &&
            preview.data.example,
    );

    return (
        <Dialog
            open
            disablePointerDismissal={
                pending || step === "report" || step === "confirm"
            }
            onOpenChange={(open, details) => {
                if (open) return;
                if (busy.current) {
                    details.cancel();
                    return;
                }

                onClose();
            }}
        >
            <DialogContent
                finalFocus={finalFocus}
                showCloseButton={!pending}
                className="flex max-h-[calc(100dvh-2rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-lg"
            >
                <DialogHeader className="gap-1 border-b border-kumo-line px-5 py-5 pr-12 sm:px-6 sm:pr-12">
                    <DialogTitle
                        ref={heading}
                        tabIndex={-1}
                        className="text-lg outline-none"
                    >
                        <span className="flex flex-row items-center gap-2 font-bold">
                            <IconBuildingStorePin
                                stroke={2}
                                className="size-5 opacity-60"
                            />
                            <span>{TITLES[step]}</span>
                        </span>
                    </DialogTitle>

                    <DialogDescription className="truncate">
                        {transaction.description} for{" "}
                        {money(transaction.amount, transaction.currency)}
                    </DialogDescription>
                </DialogHeader>

                <div
                    inert={pending}
                    aria-busy={pending}
                    className="min-h-0 overflow-y-auto overscroll-contain"
                >
                    <LazyMotion features={domMax}>
                        <AnimatePresence
                            key="merchant-animate"
                            mode="wait"
                            initial={false}
                        >
                            {step === "search" && (
                                <m.div
                                    {...STEP_ANIMATE_CONFIG}
                                    key="search-step-animate"
                                    className={STEP_CLASSNAME}
                                >
                                    <form
                                        className="flex items-end gap-2"
                                        onSubmit={(event) => {
                                            event.preventDefault();
                                            event.stopPropagation();
                                            const term = query.trim();
                                            if (submittedQuery === term)
                                                void search.refetch();
                                            else setSubmittedQuery(term);
                                        }}
                                    >
                                        <Field
                                            label="Search brands and locations"
                                            value={query}
                                            onChange={({ currentTarget }) =>
                                                setQuery(currentTarget.value)
                                            }
                                            maxLength={
                                                MERCHANT_SEARCH_MAX_LENGTH
                                            }
                                            autoComplete="off"
                                            containerClassName="min-w-0 flex-1"
                                        />

                                        <Button
                                            type="submit"
                                            variant="tertiary-subtle"
                                            icon={IconSearch}
                                            loading={search.isFetching}
                                            disabled={query.trim().length < 2}
                                        >
                                            Search
                                        </Button>
                                    </form>

                                    {search.isError && (
                                        <p role="alert">
                                            Merchant search is unavailable. Try
                                            searching again.
                                        </p>
                                    )}

                                    {search.data?.communityUnavailable && (
                                        <p
                                            role="status"
                                            className="text-muted-foreground"
                                        >
                                            Community search is unavailable.
                                            Saved merchants are still available.
                                        </p>
                                    )}

                                    {search.data && (
                                        <SearchResults
                                            merchants={search.data.merchants}
                                            onSelect={(option) =>
                                                select({
                                                    target: {
                                                        source: option.source,
                                                        id: option.id,
                                                    },
                                                    name: option.name,
                                                    canShare:
                                                        (option.source ===
                                                            "community" &&
                                                            !option.localOnly) ||
                                                        Boolean(
                                                            option.remoteId,
                                                        ),
                                                })
                                            }
                                            reportButton={
                                                preview.data
                                                    ?.sharingAvailable ? (
                                                    <Button
                                                        type="button"
                                                        variant="primary"
                                                        onClick={() => {
                                                            if (!draft.name)
                                                                setDraft({
                                                                    ...draft,
                                                                    name: submittedQuery,
                                                                });
                                                            openStep("report");
                                                        }}
                                                        icon={IconPlus}
                                                        className="mt-3 h-8 min-h-0 px-3 py-1.75 text-sm"
                                                    >
                                                        Contribute a new
                                                        merchant
                                                    </Button>
                                                ) : null
                                            }
                                        />
                                    )}

                                    {active && !undone && (
                                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-kumo-line p-3">
                                            <p className="font-medium">
                                                Your saved merchant correction
                                            </p>

                                            <Button
                                                type="button"
                                                variant="secondary"
                                                disabled={pending}
                                                onClick={() =>
                                                    void manage("undo")
                                                }
                                            >
                                                Undo local change
                                            </Button>
                                        </div>
                                    )}

                                    {undone && (
                                        <p role="status">
                                            Local change undone.
                                        </p>
                                    )}

                                    {delivery.data && (
                                        <ContributionStatus
                                            delivery={delivery.data}
                                            busy={pending}
                                            manage={manage}
                                        />
                                    )}
                                </m.div>
                            )}

                            {step === "report" && (
                                <m.div
                                    {...STEP_ANIMATE_CONFIG}
                                    key="report-step-animate"
                                    className={STEP_CLASSNAME}
                                >
                                    <MerchantReportForm
                                        draft={draft}
                                        logo={logo}
                                        formId={reportFormId}
                                        onDraftChange={setDraft}
                                        onLogoChange={setLogo}
                                        onContinue={(report) =>
                                            select({
                                                target: {
                                                    source: "new",
                                                    report,
                                                },
                                                name: report.name,
                                                canShare: true,
                                            })
                                        }
                                    />
                                </m.div>
                            )}

                            {step === "confirm" && selected && (
                                <m.div
                                    {...STEP_ANIMATE_CONFIG}
                                    key="confirm-step-animate"
                                    className={STEP_CLASSNAME}
                                >
                                    <MerchantCard
                                        name={selected.name}
                                        logo={logo}
                                    />

                                    <MerchantReview
                                        preview={preview.data}
                                        loading={preview.isFetching}
                                        retry={
                                            preview.isError
                                                ? () => void preview.refetch()
                                                : undefined
                                        }
                                        reporting={sharedReport}
                                        sharingEnabled={sharingEnabled}
                                        share={share}
                                        similar={similar}
                                        reviewed={reviewed}
                                        logoName={logo?.file.name}
                                        previousMerchant={transaction.merchant}
                                        onShare={(checked) =>
                                            setConsentToken(
                                                checked
                                                    ? exampleToken
                                                    : undefined,
                                            )
                                        }
                                        onSimilar={setSimilar}
                                        onReview={setReviewed}
                                    />
                                </m.div>
                            )}

                            {step === "complete" && result && (
                                <m.div
                                    {...STEP_ANIMATE_CONFIG}
                                    className={STEP_CLASSNAME}
                                    key="complete-step-animate"
                                >
                                    <MerchantCard
                                        name={
                                            undone
                                                ? "Local change undone"
                                                : (selected?.name ??
                                                  "Merchant updated")
                                        }
                                        success
                                    />

                                    {!undone && (
                                        <p role="status">
                                            {result.similarCount
                                                ? `This transaction and ${result.similarCount} similar transactions were updated.`
                                                : "This transaction was updated."}
                                        </p>
                                    )}

                                    {result.contributionQueued && (
                                        <ContributionStatus
                                            delivery={delivery.data}
                                            busy={pending}
                                            manage={manage}
                                        />
                                    )}
                                </m.div>
                            )}

                            {error && (
                                <p
                                    role="alert"
                                    className="rounded-md border border-destructive/25 px-3 py-2 text-destructive"
                                >
                                    {error}
                                </p>
                            )}
                        </AnimatePresence>
                    </LazyMotion>
                </div>

                <DialogFooter className="shrink-0 flex-wrap border-t border-kumo-line bg-kumo-tint/30 px-5 py-4 sm:px-6">
                    {step === "search" && (
                        <Button
                            type="button"
                            variant="secondary"
                            onClick={onClose}
                        >
                            Cancel
                        </Button>
                    )}

                    {step === "report" && (
                        <>
                            <Button
                                type="button"
                                variant="secondary"
                                onClick={() => openStep("search")}
                            >
                                Back
                            </Button>

                            <Button
                                type="submit"
                                form={reportFormId}
                                variant="primary"
                            >
                                Review report
                            </Button>
                        </>
                    )}

                    {step === "confirm" && (
                        <>
                            <Button
                                type="button"
                                variant="secondary"
                                disabled={pending}
                                onClick={() =>
                                    openStep(sharedReport ? "report" : "search")
                                }
                            >
                                Back
                            </Button>

                            <Button
                                type="button"
                                variant="primary"
                                loading={pending}
                                disabled={
                                    !preview.isSuccess ||
                                    (sharedReport &&
                                        (!sharingEnabled || !share))
                                }
                                onClick={() => void apply()}
                            >
                                {sharedReport
                                    ? "Submit report and update"
                                    : "Update this transaction"}
                            </Button>
                        </>
                    )}

                    {step === "complete" && (
                        <>
                            {!undone && (
                                <Button
                                    type="button"
                                    variant="secondary"
                                    loading={pending}
                                    onClick={() => void manage("undo")}
                                >
                                    Undo local change
                                </Button>
                            )}

                            <Button
                                type="button"
                                variant="primary"
                                disabled={pending}
                                onClick={onClose}
                            >
                                Done
                            </Button>
                        </>
                    )}
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
};

const TITLES: Record<Step, string> = {
    search: "Fix merchant match",
    report: "Add a missing merchant",
    confirm: "Review merchant change",
    complete: "Merchant change",
};

/** Distinguish merchant branches by name and locality before any data is shared. */
const SearchResults = ({
    merchants,
    onSelect,
    reportButton,
}: {
    merchants: CorrectionSearchResult[];
    onSelect: (option: CorrectionSearchResult) => void;
    reportButton?: JSX.Element | null;
}): JSX.Element => {
    if (!merchants.length)
        return (
            <p
                role="status"
                className="flex min-h-32 w-full flex-col items-center justify-center gap-2 rounded-xl border border-kumo-line bg-kumo-tint/60 px-3 py-6 text-muted-foreground"
            >
                <IconBuildingFactory stroke={2} />
                <span className="max-w-xs text-center font-medium text-pretty">
                    We don't have any merchants that match your search
                </span>

                {reportButton}
            </p>
        );

    return (
        <ul className="divide-y divide-kumo-line rounded-lg border border-kumo-line">
            {merchants.map((option) => (
                <li key={`${option.source}-${option.id}`}>
                    <button
                        type="button"
                        className="flex min-h-12 w-full items-center gap-3 px-3 py-2 text-left hover:bg-kumo-tint focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
                        onClick={() => onSelect(option)}
                    >
                        <IconBuildingStore
                            className="size-5 shrink-0 text-muted-foreground"
                            aria-hidden="true"
                        />

                        <span className="min-w-0 flex-1">
                            <span className="block font-medium wrap-break-word">
                                {option.name}
                            </span>

                            <span className="block text-xs wrap-break-word text-muted-foreground">
                                {[
                                    option.brandName,
                                    option.locality,
                                    option.domain,
                                    option.pending ? "Awaiting review" : null,
                                ]
                                    .filter(Boolean)
                                    .join(" · ") ||
                                    (option.kind === "branch"
                                        ? "Branch"
                                        : option.kind === "brand"
                                          ? "Brand"
                                          : "Business")}
                            </span>
                        </span>

                        <IconChevronRight
                            className="size-4 shrink-0 text-muted-foreground"
                            aria-hidden="true"
                        />
                    </button>
                </li>
            ))}
        </ul>
    );
};

const MerchantCard = ({
    name,
    logo,
    success = false,
}: {
    name: string;
    logo?: MerchantLogoDraft | undefined;
    success?: boolean;
}): JSX.Element => {
    const Icon = success ? IconCheck : IconBuildingStore;

    return (
        <div className="flex items-center gap-3 rounded-lg border border-kumo-line bg-kumo-tint p-3 font-medium">
            <div className="relative flex size-8 items-center justify-center overflow-hidden rounded-full">
                {logo && <MerchantCardLogo file={logo.file} />}

                <Icon
                    className="size-4 shrink-0 opacity-50"
                    aria-hidden="true"
                />
            </div>

            <span className="wrap-break-word">{name}</span>
        </div>
    );
};

/** Previews the draft locally without sending it to the Next.js image optimizer. */
const MerchantCardLogo = ({ file }: { file: File }): JSX.Element | null => {
    const [preview, setPreview] = useState<{ file: File; url: string }>();

    // Own the URL for the lifetime of this file in the review card
    useEffect(() => {
        const url = URL.createObjectURL(file);
        setPreview({ file, url });

        return () => URL.revokeObjectURL(url);
    }, [file]);

    if (preview?.file !== file) return null;

    return (
        <Image
            src={preview.url}
            alt={file.name}
            fill
            sizes="40px"
            className="z-5 object-cover"
            unoptimized
        />
    );
};

/** Keep local undo separate from cancelling or withdrawing the shared example. */
const ContributionStatus = ({
    delivery,
    busy,
    manage,
}: {
    delivery?: MerchantContributionDelivery | null;
    busy: boolean;
    manage: (action: "cancel" | "withdraw") => Promise<void>;
}): JSX.Element => (
    <div className="space-y-2 rounded-lg border border-kumo-line bg-kumo-tint p-3">
        <p role="status">{deliveryMessage(delivery)}</p>

        {delivery?.state === "queued" &&
            delivery.attempts === 0 &&
            delivery.operation === "submit" && (
                <Button
                    type="button"
                    variant="secondary"
                    disabled={busy}
                    onClick={() => void manage("cancel")}
                >
                    Cancel contribution
                </Button>
            )}

        {delivery?.state === "sent" && (
            <Button
                type="button"
                variant="secondary"
                disabled={busy}
                onClick={() => void manage("withdraw")}
            >
                Withdraw transaction example
            </Button>
        )}
    </div>
);

/** Use separate status copy for local success, submission and withdrawal. */
const deliveryMessage = (
    delivery: MerchantContributionDelivery | null | undefined,
): string => {
    if (delivery?.state === "cancelled")
        return "Contribution cancelled before sending.";
    if (delivery?.state === "withdrawn")
        return "Transaction example withdrawn.";
    if (delivery?.state === "sent") return "Contribution sent to Stash.";
    if (delivery?.state === "failed")
        return delivery.operation === "withdraw"
            ? "The withdrawal could not be delivered."
            : "The contribution could not be delivered.";
    if (delivery?.operation === "withdraw") return "Withdrawal queued.";
    if (delivery?.errorCode === "rate_limited")
        return "Submission limit reached. Stash will retry automatically when the limit resets.";

    return "Contribution queued. Stash will send it in the background.";
};
