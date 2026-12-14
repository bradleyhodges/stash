"use client";

import { Button } from "@repo/design-system/components/button";
import { Textarea } from "@repo/design-system/components/textarea";
import { type FormEvent, type JSX, useState } from "react";
import { Field } from "@/app/components/wealth/forms/field";
import { merchantReport } from "@/lib/transactions/merchant-correction";
import { MerchantLogoField } from "../../assets";
import type { MerchantCorrectionSharedClientProps } from "../../types";
import { ParentBrandField } from "./parent-brand";

const MERCHANT_TYPES = [
    { kind: "business", label: "Independent/local business" },
    { kind: "brand", label: "Large retail chain with multiple locations" },
    { kind: "branch", label: "Specific branch of a retail chain" },
] as const;

/** Collects public business details before displaying the private consent review. */
export const MerchantCorrectionReportForm = ({
    draft,
    logo,
    onDraftChange,
    onLogoChange,
    onContinue,
    formId,
}: Pick<
    MerchantCorrectionSharedClientProps,
    | "draft"
    | "logo"
    | "onDraftChange"
    | "onLogoChange"
    | "onContinue"
    | "formId"
>): JSX.Element => {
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
                placeholder="https://example.com/about"
                help="A URL on the brand's website where customers can find more information"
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

            <MerchantLogoField value={logo} onChange={onLogoChange} />

            {/* <MerchantLocationField
                value={draft.location}
                onChange={(location) => onDraftChange({ ...draft, location })}
            /> */}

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
