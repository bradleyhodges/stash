"use client";

import { Button } from "@repo/design-system/components/button";
import type { ReactElement } from "react";
import { type ReactNode, useState } from "react";
import { RecordsSample } from "@/app/components/loading/records";
import { useIncomeReceipts } from "@/lib/income/client";
import {
    filterReceipts,
    type ReceiptPeriod,
    type ReceiptReview,
    receiptPeriod,
} from "@/lib/income/receipt-view";
import type { IncomeState } from "@/lib/income/types";
import { dateLabel } from "@/lib/wealth/format";
import { today } from "../../wealth/forms/values";
import { CollectionFooter } from "../../wealth/shared/collection-footer";
import { EmptyState } from "../../wealth/shared/empty-state";
import { LoadState } from "../../wealth/shared/load-state";
import { Notice } from "../../wealth/shared/notice";
import {
    Section,
    SectionContent,
    SectionHeader,
} from "../../wealth/shared/section";
import { PeriodFilters } from "./period-filters";
import { ReviewFilters } from "./review-filters";
import { ReceiptsTable } from "./table";
import { ReceiptTotals } from "./totals";

/** Coordinates the selected receipt dataset, current page and local review filters. */
export const Receipts = ({
    state,
    heading,
}: {
    state: IncomeState;
    heading: ReactNode;
}): ReactElement => {
    const current = today();

    // Keep remote date and provider filters separate from local review filters
    const [period, setPeriod] = useState<ReceiptPeriod>("month");
    const [dates, setDates] = useState(() => receiptPeriod("month", current));
    const [provider, setProvider] = useState<"bank" | "stripe">("bank");
    const [mode, setMode] = useState<"live" | "test">("live");
    const [bankView, setBankView] = useState<"receipts" | "debits">("receipts");
    const [page, setPage] = useState(1);
    const [search, setSearch] = useState("");
    const [review, setReview] = useState<ReceiptReview>("all");
    const query = useIncomeReceipts(
        dates.from,
        dates.to,
        provider,
        page,
        mode,
        bankView,
    );
    const rows = filterReceipts(query.data?.receipts ?? [], search, review);

    /** Resets local review filters when the selected receipt dataset changes. */
    const resetReview = (): void => {
        setSearch("");
        setReview("all");
    };

    return (
        <Section>
            <SectionHeader>{heading}</SectionHeader>

            <SectionContent>
                {query.data && query.error && (
                    <Notice>
                        The refresh failed. Showing the last loaded records.{" "}
                        <Button
                            variant="ghost"
                            onClick={() => void query.refetch()}
                        >
                            Retry
                        </Button>
                    </Notice>
                )}

                <PeriodFilters
                    period={period}
                    dates={dates}
                    provider={provider}
                    mode={mode}
                    bankView={bankView}
                    onBankViewChange={(value) => {
                        setBankView(value);
                        setPage(1);
                        resetReview();
                    }}
                    onProviderChange={(value) => {
                        setProvider(value);
                        setMode("live");
                        setPage(1);
                        resetReview();
                    }}
                    onModeChange={(value) => {
                        setMode(value);
                        setPage(1);
                        resetReview();
                    }}
                    onPeriodChange={(value) => {
                        setPeriod(value);
                        if (value !== "custom")
                            setDates(receiptPeriod(value, current));
                        setPage(1);
                        resetReview();
                    }}
                    onDatesChange={(value) => {
                        setDates(value);
                        setPage(1);
                        resetReview();
                    }}
                />

                <p className="text-sm text-kumo-subtle">
                    {dateLabel(dates.from)} – {dateLabel(dates.to)} ·{" "}
                    {provider === "bank"
                        ? bankView === "debits"
                            ? "Posted bank debits — assign only reversals of income payments"
                            : "Settled bank deposits and matched reversals"
                        : mode === "live"
                          ? "Live Stripe receipts"
                          : "Simulated Stripe receipts"}
                </p>

                {!query.data ? (
                    <LoadState
                        label="Loading income receipts…"
                        error={query.error}
                        retry={() => void query.refetch()}
                    >
                        <RecordsSample />
                    </LoadState>
                ) : (
                    <>
                        {(provider === "stripe" || bankView === "receipts") && (
                            <ReceiptTotals totals={query.data.totals} />
                        )}

                        {query.data.receipts.length > 0 && (
                            <ReviewFilters
                                search={search}
                                review={review}
                                total={query.data.receipts.length}
                                visible={rows.length}
                                setSearch={setSearch}
                                setReview={setReview}
                                resetReview={resetReview}
                            />
                        )}

                        {rows.length ? (
                            <ReceiptsTable rows={rows} state={state} />
                        ) : (
                            <ReceiptEmptyState
                                hasReceipts={query.data.receipts.length > 0}
                                provider={provider}
                                onReset={resetReview}
                            />
                        )}

                        <CollectionFooter
                            {...query.data.pagination}
                            onPage={(next) => {
                                setPage(next);
                                resetReview();
                            }}
                        />
                    </>
                )}
            </SectionContent>
        </Section>
    );
};

/** Explains whether the dataset is empty or the review filters excluded its receipts. */
const ReceiptEmptyState = ({
    hasReceipts,
    provider,
    onReset,
}: {
    hasReceipts: boolean;
    provider: "bank" | "stripe";
    onReset: () => void;
}): ReactElement => (
    <EmptyState
        title={
            hasReceipts
                ? "No receipts match these review filters"
                : "No receipts in this period"
        }
        description={
            hasReceipts
                ? "Clear the page filters or move to another page. Period totals above are unchanged."
                : provider === "stripe"
                  ? "Choose another period or check the import status in the Stripe tab."
                  : "Settled bank deposits appear here after synchronisation. Try another period."
        }
        action={
            hasReceipts ? (
                <Button variant="secondary" onClick={onReset}>
                    Clear review filters
                </Button>
            ) : undefined
        }
    />
);
