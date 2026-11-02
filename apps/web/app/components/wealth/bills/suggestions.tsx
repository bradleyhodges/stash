import type { ReactNode } from "react";

import type { useSuggestions } from "@/lib/transactions/client";
import { dateLabel, money } from "@/lib/wealth/format";

import { AccountLabel } from "../shared/account-label";
import { EmptyState } from "../shared/empty-state";
import { LoadState } from "../shared/load-state";
import { Section, SectionContent, SectionHeader } from "../shared/section";
import { SuggestionDecision } from "./suggestion-decision";

export function BillsSuggestions({
    query,
    heading,
}: {
    query: ReturnType<typeof useSuggestions>;
    heading: ReactNode;
}) {
    return (
        <Section>
            <SectionHeader>{heading}</SectionHeader>
            <SectionContent>
                {!query.data ? (
                    <LoadState
                        error={query.error}
                        retry={() => void query.refetch()}
                    />
                ) : (
                    <>
                        {query.data.suggestions.length ? (
                            <div className="divide-y divide-kumo-line">
                                {query.data.suggestions.map((row) => (
                                    <div
                                        key={row.key}
                                        className="flex flex-wrap items-center justify-between gap-4 py-4"
                                    >
                                        <div>
                                            <div className="text-sm font-medium">
                                                {row.name}
                                            </div>
                                            <div className="mt-1 text-sm text-kumo-subtle">
                                                {row.occurrences} similar{" "}
                                                {row.direction === "income"
                                                    ? "deposits"
                                                    : "payments"}{" "}
                                                ·{" "}
                                                <AccountLabel
                                                    name={row.accountName}
                                                    logo={row.accountLogo}
                                                />
                                            </div>
                                        </div>
                                        <div className="flex flex-wrap items-center gap-4">
                                            <div className="text-right text-sm tabular-nums">
                                                {money(
                                                    row.amount,
                                                    row.currency,
                                                )}{" "}
                                                / {row.frequency}
                                                <div className="mt-1 text-sm text-kumo-subtle">
                                                    Next estimated{" "}
                                                    {dateLabel(row.nextDue)}
                                                </div>
                                            </div>
                                            <SuggestionDecision
                                                suggestion={row}
                                            />
                                            <SuggestionDecision
                                                suggestion={row}
                                                dismiss
                                            />
                                        </div>
                                    </div>
                                ))}
                            </div>
                        ) : (
                            <EmptyState
                                title="No new patterns to review"
                                description="Suggestions appear after at least three settled payments with a consistent amount and schedule. Your accepted and dismissed suggestions stay out of this list."
                            />
                        )}
                        <p className="text-sm text-kumo-subtle">
                            Based on {query.data.sampleSize.toLocaleString()}{" "}
                            cached transactions
                            {query.data.limited ? " (scan limit reached)" : ""}.
                            Transfers and pending payments are excluded.
                        </p>
                    </>
                )}
            </SectionContent>
        </Section>
    );
}
