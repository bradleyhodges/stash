"use client";

import { Badge } from "@repo/design-system/components/badge";
import { Button } from "@repo/design-system/components/kumo/components/button";
import type { ReactNode } from "react";
import { useIncome } from "@/lib/income/client";
import { useTabPage, useUrlTab } from "@/lib/navigation/use-url-tab";
import { useLinkedRecord } from "@/lib/wealth/use-linked-record";
import { CollectionFooter } from "../wealth/shared/collection-footer";
import { LoadState } from "../wealth/shared/load-state";
import { Metrics } from "../wealth/shared/metrics";
import { Notice } from "../wealth/shared/notice";
import { Tabs, ViewTabsList, ViewTabsPanel } from "../wealth/shared/view-tabs";
import { EmploymentSection } from "./employment/section";
import { Receipts } from "./receipts/receipts";
import { RentalSection } from "./rental/section";
import { RulesSection } from "./rules/section";
import { type IncomeSection, incomeSections } from "./sections";
import { StripeSection } from "./stripe/section";

export function IncomeContent({
    initialSection = "employment",
    headings,
}: {
    initialSection?: IncomeSection;
    headings: Record<IncomeSection, ReactNode>;
}) {
    const [section, setSection] = useUrlTab<IncomeSection>({
        values: ["employment", "rental", "receipts", "rules", "stripe"],
        defaultValue: initialSection,
        queryKey: "section",
        recordPrefixes: { employment: "employment-" },
    });
    const [page, setPage] = useTabPage(section);
    const query = useIncome(page, section === "stripe");
    const state = query.data;
    const missingRecord = useLinkedRecord({
        prefix: section === "employment" ? "employment" : "",
        pagination: state?.pagination.employments,
        ready: section === "employment" && !query.isFetching && !query.error,
        onPage: setPage,
    });
    const collection = {
        employment: "employments",
        rental: "rentals",
        receipts: null,
        rules: "rules",
        stripe: "stripeConnections",
    } as const;
    const pageInfo =
        state && section !== "receipts"
            ? state.pagination[collection[section]]
            : null;

    return (
        <>
            {missingRecord && (
                <Notice>The linked employment is no longer available.</Notice>
            )}

            {state && query.error && (
                <Notice>
                    The latest income refresh failed. Showing the last loaded
                    records.{" "}
                    <Button
                        variant="ghost"
                        onClick={() => void query.refetch()}
                    >
                        Retry
                    </Button>
                </Notice>
            )}

            {state && (
                <Metrics
                    items={[
                        {
                            label: "Employment records",
                            value: state.pagination.employments.total,
                            detail: "Salary and pay-cycle settings",
                        },
                        {
                            label: "Rental agreements",
                            value: state.pagination.rentals.total,
                            detail: "Expected rent from linked properties",
                        },
                        {
                            label: "Matching rules",
                            value: state.pagination.rules.total,
                            detail: "Manage automatic payment attribution",
                            help: "Rules identify the employment or rental agreement a receipt belongs to. When more than one rule matches, the receipt needs review. Manual assignments take precedence.",
                        },
                    ]}
                />
            )}

            <Tabs
                value={section}
                onValueChange={setSection}
                className="min-w-0 gap-5"
            >
                <ViewTabsList
                    label="Income sections"
                    items={Object.entries(incomeSections).map(
                        ([key, label]) => ({
                            value: key,
                            label: (
                                <>
                                    {key === "stripe" && (
                                        <svg
                                            xmlns="http://www.w3.org/2000/svg"
                                            version="1.1"
                                            viewBox="0 0 480 480"
                                            className="size-4"
                                            aria-hidden="true"
                                        >
                                            <path
                                                fill="#5439fc"
                                                d="M479.9993004,55.7487666l-.0047213,369.502041c-.0003863,30.2363084-24.5135834,54.7465665-54.7498917,54.7433275l-369.5072526-.0395829c-30.2345328-.0032388-54.741743-24.5159772-54.7381625-54.75051l.0437499-369.4344854C1.0466022,25.5394159,25.5527634,1.0343014,55.7829044,1.0320127l369.468224-.0279728c30.2361831-.0022892,54.7485584,24.5085434,54.748172,54.7447266ZM147.9258182,346.4581803l202.0094684-42.8933098-.0699038-157.6732125-.1761599-14.758133-218.421036,46.848848-.1189245,16.8050603-.0687713,155.2471777,16.8453271-3.5764306Z"
                                            />
                                            <polygon
                                                fill="#ffffff"
                                                points=".9927892 479.9486877 0 480 0 0 479.9938795 0 480 .9998948 1.0495039 1.0361566 .9927892 479.9486877"
                                            />
                                            <polygon
                                                fill="#ffffff"
                                                points="147.9258182 346.4581803 131.0804911 350.034611 131.1492625 194.7874333 131.268187 177.9823729 349.689223 131.133525 349.8653829 145.891658 349.9352866 303.5648705 147.9258182 346.4581803"
                                            />
                                        </svg>
                                    )}

                                    <span>
                                        {label}
                                        {key === "stripe" && (
                                            <>
                                                {" "}
                                                <span className="hidden md:inline">
                                                    integration
                                                </span>
                                            </>
                                        )}
                                    </span>

                                    {["employment", "rental"].includes(key) &&
                                        state && (
                                            <Badge
                                                className="min-w-5 bg-gray-200/90 px-1 font-semibold text-gray-700 transition-opacity group-data-active/tabs-trigger:bg-primary/10 group-data-active/tabs-trigger:text-primary/70 group-data-[state=inactive]/tabs-trigger:opacity-50"
                                                variant="secondary"
                                                data-slot="badge"
                                            >
                                                {key === "employment"
                                                    ? state.pagination
                                                          .employments.total
                                                    : state.pagination.rentals
                                                          .total}
                                            </Badge>
                                        )}
                                </>
                            ),
                        }),
                    )}
                    className="h-auto"
                    triggerClassName="gap-2"
                />

                <ViewTabsPanel
                    key={section}
                    value={section}
                    className="space-y-5"
                >
                    {!state ? (
                        <LoadState
                            error={query.error}
                            retry={() => void query.refetch()}
                        />
                    ) : (
                        <>
                            {section === "employment" && (
                                <EmploymentSection state={state} />
                            )}
                            {section === "rental" && (
                                <RentalSection
                                    state={state}
                                    heading={headings.rental}
                                />
                            )}
                            {section === "receipts" && (
                                <Receipts
                                    state={state}
                                    heading={headings.receipts}
                                />
                            )}
                            {section === "rules" && (
                                <RulesSection
                                    state={state}
                                    heading={headings.rules}
                                />
                            )}
                            {section === "stripe" && (
                                <StripeSection
                                    state={state}
                                    heading={headings.stripe}
                                />
                            )}
                            {pageInfo && (
                                <CollectionFooter
                                    page={pageInfo.page}
                                    total={pageInfo.total}
                                    hasMore={pageInfo.hasMore}
                                    onPage={setPage}
                                />
                            )}
                        </>
                    )}
                </ViewTabsPanel>
            </Tabs>
        </>
    );
}
