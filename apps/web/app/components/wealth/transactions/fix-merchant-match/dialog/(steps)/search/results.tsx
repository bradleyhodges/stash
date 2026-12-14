"use client";

import {
    IconBuildingFactory,
    IconBuildingStore,
    IconChevronRight,
} from "@tabler/icons-react";
import type { JSX } from "react";
import type { CorrectionSearchResult } from "@/lib/transactions/merchant-correction";

/** Distinguish merchant branches by name and locality before any data is shared. */
export const MerchantCorrectionSearchResults = ({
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
                key="search-results-empty"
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
        <>
            <ul
                className="divide-y divide-kumo-line rounded-lg border border-kumo-line"
                key="search-results-list"
            >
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
                                        option.pending
                                            ? "Awaiting review"
                                            : null,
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

            {reportButton}
        </>
    );
};
