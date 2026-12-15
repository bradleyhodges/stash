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
import { IconBuildingStorePin } from "@tabler/icons-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, domMax, LazyMotion, m } from "motion/react";
import { useRouter } from "next/navigation";
import { type JSX, type RefObject, useId, useRef, useState } from "react";
import { useCsrf } from "@/app/context/csrf-provider";
import { randomUUID } from "@/lib/random-uuid";
import type {
    MerchantContributionDelivery,
    MerchantCorrectionCommand,
    MerchantCorrectionPreview,
    MerchantCorrectionResult,
    MerchantReportDraft,
} from "@/lib/transactions/merchant-correction";
import {
    MerchantCorrectionRequestError,
    requestMerchantCorrection,
} from "@/lib/transactions/request-merchant-correction";
import type { Transaction } from "@/lib/transactions/types";
import { money } from "@/lib/wealth/format";
import { MerchantCorrectionCompleteStep } from "./(steps)/complete";
import { MerchantCorrectionConfirmStep } from "./(steps)/confirm";
import { MerchantCorrectionReportForm } from "./(steps)/report";
import { MerchantCorrectionSearchStep } from "./(steps)/search";
import { type MerchantLogoDraft, readMerchantLogo } from "./assets";
import { STEP_ANIMATE_CONFIG, STEP_CLASSNAME } from "./step";
import type {
    CorrectionSelection,
    MerchantCorrectionDeliveryQuery,
    MerchantCorrectionPreviewQuery,
    SetConsentTokenCallback,
} from "./types";

type Step = "search" | "report" | "confirm" | "complete";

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
    const [draft, setDraft] = useState<MerchantReportDraft>({
        kind: "business",
        name: "",
    });
    const [logo, setLogo] = useState<MerchantLogoDraft>();
    const [selected, setSelected] = useState<CorrectionSelection>();
    const [consentToken, setConsentToken]: [
        string | undefined,
        SetConsentTokenCallback,
    ] = useState<string>();
    const [similar, setSimilar] = useState(false);
    const [reviewed, setReviewed] = useState<Record<string, string>>({});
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

    const preview: MerchantCorrectionPreviewQuery = useQuery({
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
    const active: MerchantCorrectionPreview["activeCorrection"] | null =
        preview.data?.activeCorrection ?? null;
    const correctionId = result?.correctionId ?? active?.id;

    // A local undo leaves the owner's contribution available for cancellation or withdrawal
    const contributionId = result?.contributionQueued
        ? result.requestId
        : preview.data?.latestContributionRequestId;
    const delivery: MerchantCorrectionDeliveryQuery = useQuery({
        queryKey: ["merchant-correction-delivery", contributionId],
        queryFn: ({ signal }) => {
            if (!contributionId) return null;

            return requestMerchantCorrection<MerchantContributionDelivery | null>(
                csrfToken,
                { action: "status", requestId: contributionId },
                signal,
            );
        },
        enabled: Boolean(contributionId),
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
        setReviewed({});
        request.current = null;
        openStep("confirm");
    };

    // A refreshed or automatically matched row must never inherit an earlier manual approval
    const candidates = preview.data?.reviewableTransactions ?? [];
    const reviewedIds = candidates
        .filter(
            (row) =>
                (!similar || !row.automatic) &&
                reviewed[row.id] === row.version,
        )
        .map((row) => row.id);

    /** Bind each selection to the version visible when the user checked the row. */
    const review = (ids: string[]): void => {
        setReviewed(
            Object.fromEntries(
                candidates
                    .filter((row) => ids.includes(row.id))
                    .map(({ id, version }) => [id, version]),
            ),
        );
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
        const reviewedTransactionVersions = Object.fromEntries(
            reviewedIds.map((id) => [id, reviewed[id]]),
        );
        const settings = JSON.stringify([
            consent,
            similar,
            reviewedTransactionVersions,
        ]);
        if (request.current?.settings !== settings)
            request.current = { settings, id: randomUUID() };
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
                                ? reviewedIds
                                : undefined,
                            reviewedTransactionVersions: sharedReport
                                ? reviewedTransactionVersions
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
                    setReviewed({});
                    setSimilar(false);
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
        // Local corrections and hosted contributions have independent lifetimes
        let command: MerchantCorrectionCommand;
        if (action === "undo") {
            if (!correctionId) return;
            command = { action, correctionId };
        } else {
            if (!contributionId) return;
            command = { action, requestId: contributionId };
        }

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

    // Search can offer a missing merchant before there is a selection to review
    const sharingAvailable = preview.data?.sharingAvailable ?? false;
    const sharingEnabled = Boolean(
        sharingAvailable && selected?.canShare && preview.data?.example,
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
                                <MerchantCorrectionSearchStep
                                    sharingAvailable={sharingAvailable}
                                    draft={draft}
                                    setDraft={setDraft}
                                    active={active}
                                    undone={undone}
                                    pending={pending}
                                    manage={manage}
                                    delivery={delivery}
                                    openStep={openStep}
                                    select={select}
                                />
                            )}

                            {step === "report" && (
                                <m.div
                                    {...STEP_ANIMATE_CONFIG}
                                    key="report-step-animate"
                                    className={STEP_CLASSNAME}
                                >
                                    <MerchantCorrectionReportForm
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
                                <MerchantCorrectionConfirmStep
                                    transaction={transaction}
                                    selected={selected}
                                    logo={sharedReport ? logo : undefined}
                                    sharingEnabled={sharingEnabled}
                                    share={share}
                                    similar={similar}
                                    reviewed={reviewedIds}
                                    preview={preview}
                                    sharedReport={sharedReport}
                                    setConsentToken={setConsentToken}
                                    setSimilar={setSimilar}
                                    setReviewed={review}
                                    exampleToken={exampleToken}
                                />
                            )}

                            {step === "complete" && result && (
                                <MerchantCorrectionCompleteStep
                                    undone={undone}
                                    selected={selected}
                                    result={result}
                                    delivery={delivery}
                                    pending={pending}
                                    manage={manage}
                                />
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
