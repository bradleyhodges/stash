"use client";

import { Button } from "@repo/design-system/components/button";
import { IconPlus, IconSearch } from "@tabler/icons-react";
import { useQuery } from "@tanstack/react-query";
import { m } from "motion/react";
import { useState } from "react";
import { Field } from "@/app/components/wealth/forms/field";
import { useCsrf } from "@/app/context/csrf-provider";
import type { CorrectionSearchResult } from "@/lib/transactions/merchant-correction";
import { MERCHANT_SEARCH_MAX_LENGTH } from "@/lib/transactions/merchant-correction";
import { requestMerchantCorrection } from "@/lib/transactions/request-merchant-correction";
import { ContributionStatus } from "../../contribution-status";
import { STEP_ANIMATE_CONFIG, STEP_CLASSNAME } from "../../step";
import type { MerchantCorrectionSharedClientProps } from "../../types";
import { MerchantCorrectionSearchResults } from "./results";

export const MerchantCorrectionSearchStep = ({
    sharingAvailable,
    draft,
    setDraft,
    active,
    undone,
    pending,
    manage,
    delivery,
    openStep,
    select,
}: Pick<
    MerchantCorrectionSharedClientProps,
    | "sharingAvailable"
    | "draft"
    | "setDraft"
    | "active"
    | "undone"
    | "pending"
    | "manage"
    | "delivery"
    | "openStep"
    | "select"
>) => {
    const [query, setQuery] = useState("");
    const [submittedQuery, setSubmittedQuery] = useState("");
    const { csrfToken } = useCsrf();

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

    return (
        <m.div
            {...STEP_ANIMATE_CONFIG}
            key="search-step-animate"
            className={STEP_CLASSNAME}
        >
            <form
                className="flex items-end gap-2"
                key="search-form"
                onSubmit={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    const term = query.trim();
                    if (submittedQuery === term) void search.refetch();
                    else setSubmittedQuery(term);
                }}
            >
                <Field
                    label="Search brands and locations"
                    value={query}
                    onChange={({ currentTarget }) =>
                        setQuery(currentTarget.value)
                    }
                    maxLength={MERCHANT_SEARCH_MAX_LENGTH}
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
                <p role="alert" key="search-error">
                    Merchant search is unavailable. Try searching again.
                </p>
            )}

            {search.data?.communityUnavailable && (
                <p
                    role="status"
                    className="text-muted-foreground"
                    key="search-community-unavailable"
                >
                    Community search is unavailable. Saved merchants are still
                    available.
                </p>
            )}

            {search.data && (
                <MerchantCorrectionSearchResults
                    key="search-results"
                    merchants={search.data.merchants}
                    onSelect={(option) =>
                        select({
                            target: {
                                source: option.source,
                                id: option.id,
                            },
                            name: option.name,
                            canShare:
                                (option.source === "community" &&
                                    !option.localOnly) ||
                                Boolean(option.remoteId),
                        })
                    }
                    reportButton={
                        sharingAvailable ? (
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
                                Contribute a new merchant
                            </Button>
                        ) : null
                    }
                />
            )}

            {active && !undone && (
                <div
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-kumo-line p-3"
                    key="search-active-merchant-correction"
                >
                    <p className="font-medium">
                        Your saved merchant correction
                    </p>

                    <Button
                        type="button"
                        variant="secondary"
                        disabled={pending}
                        onClick={() => void manage("undo")}
                    >
                        Undo local change
                    </Button>
                </div>
            )}

            {undone && (
                <p role="status" key="search-undone">
                    Local change undone.
                </p>
            )}

            {delivery.data && (
                <ContributionStatus
                    key="search-delivery"
                    delivery={delivery.data}
                    busy={pending}
                    manage={manage}
                />
            )}
        </m.div>
    );
};
