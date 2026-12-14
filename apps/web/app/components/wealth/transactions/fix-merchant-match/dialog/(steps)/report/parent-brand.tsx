"use client";

import { Button } from "@repo/design-system/components/button";
import { IconSearch } from "@tabler/icons-react";
import { useQuery } from "@tanstack/react-query";
import { type JSX, useState } from "react";
import { Field } from "@/app/components/wealth/forms/field";
import { useCsrf } from "@/app/context/csrf-provider";
import {
    type CorrectionSearchResult,
    MERCHANT_HOSTED_SEARCH_MIN_LENGTH,
    MERCHANT_SEARCH_MAX_LENGTH,
} from "@/lib/transactions/merchant-correction";
import { requestMerchantCorrection } from "@/lib/transactions/request-merchant-correction";

/** Reuse published and pending brands while allowing an unlisted parent name. */
export const ParentBrandField = ({
    name,
    brandId,
    onChange,
}: {
    name: string;
    brandId?: string;
    onChange: (name: string, brandId?: string) => void;
}): JSX.Element => {
    const { csrfToken } = useCsrf();
    const [query, setQuery] = useState("");
    const search = useQuery({
        queryKey: ["merchant-parent-brand", query],
        queryFn: ({ signal }) =>
            requestMerchantCorrection<{ merchants: CorrectionSearchResult[] }>(
                csrfToken,
                { action: "search", query },
                signal,
            ),
        enabled: Boolean(query),
        retry: false,
        gcTime: 0,
    });
    const brands = search.data?.merchants.filter(
        ({ source, kind, localOnly }) =>
            source === "community" && kind === "brand" && !localOnly,
    );

    return (
        <div className="space-y-2">
            <div className="flex items-end gap-2">
                <Field
                    label="Parent brand"
                    value={name}
                    onChange={({ currentTarget }) => {
                        onChange(currentTarget.value);
                        setQuery("");
                    }}
                    maxLength={160}
                    containerClassName="min-w-0 flex-1"
                    required
                />

                <Button
                    type="button"
                    shape="square"
                    variant="secondary"
                    aria-label="Find parent brand"
                    icon={IconSearch}
                    disabled={
                        name.trim().length <
                            MERCHANT_HOSTED_SEARCH_MIN_LENGTH ||
                        name.trim().length > MERCHANT_SEARCH_MAX_LENGTH
                    }
                    loading={search.isFetching}
                    onClick={() => {
                        if (query === name.trim()) void search.refetch();
                        else setQuery(name.trim());
                    }}
                />
            </div>

            {brandId && (
                <p role="status" className="text-sm text-muted-foreground">
                    Catalogue brand selected.
                </p>
            )}

            {search.isError && (
                <p role="status">
                    Parent brand search is unavailable. You can still provide
                    the brand name.
                </p>
            )}

            {!brandId && brands && (
                <ul className="max-h-36 space-y-1 overflow-auto">
                    {brands.map((brand) => (
                        <li key={brand.id}>
                            <Button
                                type="button"
                                variant="ghost"
                                className="min-h-10 w-full justify-start"
                                onClick={() => {
                                    onChange(brand.name, brand.id);
                                    setQuery("");
                                }}
                            >
                                {brand.name}
                            </Button>
                        </li>
                    ))}

                    {!brands.length && (
                        <li className="text-sm text-muted-foreground">
                            No brands found. You can keep the name you entered.
                        </li>
                    )}
                </ul>
            )}
        </div>
    );
};
