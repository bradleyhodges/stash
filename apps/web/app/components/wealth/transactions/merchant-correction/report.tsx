"use client";

import { Button } from "@repo/design-system/components/button";
import { Textarea } from "@repo/design-system/components/textarea";
import { IconSearch } from "@tabler/icons-react";
import { useQuery } from "@tanstack/react-query";
import { type FormEvent, type JSX, useState } from "react";
import { useCsrf } from "@/app/context/csrf-provider";
import {
    type CorrectionSearchResult,
    MERCHANT_HOSTED_SEARCH_MIN_LENGTH,
    MERCHANT_SEARCH_MAX_LENGTH,
    type MerchantReportDraft,
    merchantReport,
} from "@/lib/transactions/merchant-correction";
import { Field } from "../../forms/field";
import {
    MerchantLocationField,
    type MerchantLogoDraft,
    MerchantLogoField,
} from "./assets";
import { requestMerchantCorrection } from "./client";

/** Collects public business details before displaying the private consent review. */
export const MerchantReportForm = ({
    draft,
    logo,
    onDraftChange,
    onLogoChange,
    onContinue,
    formId,
}: {
    draft: MerchantReportDraft;
    logo?: MerchantLogoDraft;
    onDraftChange: (value: MerchantReportDraft) => void;
    onLogoChange: (value?: MerchantLogoDraft) => void;
    onContinue: (draft: MerchantReportDraft) => void;
    formId: string;
}): JSX.Element => {
    const [error, setError] = useState("");

    /** Validate the draft without uploading or reading private transaction fields. */
    const submit = (event: FormEvent<HTMLFormElement>): void => {
        event.preventDefault();
        event.stopPropagation();
        const result = merchantReport.safeParse({
            ...draft,
            description: draft.description?.trim() || undefined,
            domain: draft.domain?.trim() || undefined,
            helpUrl: draft.helpUrl?.trim() || undefined,
            locality: draft.locality?.trim() || undefined,
            brandName: draft.brandId
                ? undefined
                : draft.brandName?.trim() || undefined,
        });
        if (!result.success) {
            const field = result.error.issues[0]?.path[0];
            setError(
                field === "domain"
                    ? "Enter the website domain only, such as example.com."
                    : field === "brandName"
                      ? "Enter the name of the parent brand."
                      : field === "locality"
                        ? "Enter a branch locality or place a pin on the map."
                        : field === "helpUrl"
                          ? "Enter a public HTTPS help link without credentials or a port."
                          : "Check the business name and description.",
            );
            return;
        }

        onContinue(result.data);
    };

    return (
        <form id={formId} className="space-y-4" onSubmit={submit}>
            <Field
                label="Merchant name"
                value={draft.name}
                onChange={({ currentTarget }) =>
                    onDraftChange({ ...draft, name: currentTarget.value })
                }
                maxLength={160}
                required
            />

            <fieldset className="space-y-2">
                <legend className="mb-2 font-medium">Merchant type</legend>

                {MERCHANT_TYPES.map(({ kind, label }) => (
                    <label
                        key={kind}
                        className="flex min-h-10 cursor-pointer items-center gap-2 rounded-md border border-kumo-line px-3"
                    >
                        <input
                            type="radio"
                            name={`${formId}-kind`}
                            className="accent-primary"
                            checked={draft.kind === kind}
                            onChange={() =>
                                onDraftChange({
                                    ...draft,
                                    kind,
                                    brandName: undefined,
                                    brandId: undefined,
                                })
                            }
                        />

                        {label}
                    </label>
                ))}
            </fieldset>

            {draft.kind === "branch" && (
                <ParentBrandField
                    name={draft.brandName ?? ""}
                    brandId={draft.brandId}
                    onChange={(brandName, brandId) =>
                        onDraftChange({ ...draft, brandName, brandId })
                    }
                />
            )}

            {draft.kind !== "brand" && (
                <Field
                    label="Locality"
                    hint={
                        draft.kind === "branch"
                            ? "Enter a suburb or street if you leave the map pin empty."
                            : "For example, Perth WA or Oxford Street, London."
                    }
                    value={draft.locality ?? ""}
                    onChange={({ currentTarget }) =>
                        onDraftChange({
                            ...draft,
                            locality: currentTarget.value,
                        })
                    }
                    maxLength={160}
                />
            )}

            <Field label="Business description">
                {({ id, "aria-describedby": describedBy }) => (
                    <Textarea
                        id={id}
                        aria-describedby={describedBy}
                        rows={2}
                        maxLength={600}
                        value={draft.description ?? ""}
                        onChange={({ currentTarget }) =>
                            onDraftChange({
                                ...draft,
                                description: currentTarget.value,
                            })
                        }
                    />
                )}
            </Field>

            <div className="grid gap-4 sm:grid-cols-2">
                <Field
                    label="Website domain"
                    placeholder="example.com"
                    autoComplete="off"
                    inputMode="url"
                    maxLength={253}
                    value={draft.domain ?? ""}
                    onChange={({ currentTarget }) =>
                        onDraftChange({ ...draft, domain: currentTarget.value })
                    }
                />

                <Field
                    label="Help or business information URL"
                    type="url"
                    maxLength={512}
                    value={draft.helpUrl ?? ""}
                    onChange={({ currentTarget }) =>
                        onDraftChange({
                            ...draft,
                            helpUrl: currentTarget.value,
                        })
                    }
                />
            </div>

            <MerchantLogoField value={logo} onChange={onLogoChange} />

            <MerchantLocationField
                value={draft.location}
                onChange={(location) => onDraftChange({ ...draft, location })}
            />

            {error && (
                <p role="alert" className="text-sm text-destructive">
                    {error}
                </p>
            )}

            <Button type="submit" className="sr-only" tabIndex={-1}>
                Review report
            </Button>
        </form>
    );
};

const MERCHANT_TYPES = [
    { kind: "business", label: "Independent business" },
    { kind: "brand", label: "Brand across multiple locations" },
    { kind: "branch", label: "Specific branch of a brand" },
] as const;

/** Reuse published and pending brands while allowing an unlisted parent name. */
const ParentBrandField = ({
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
