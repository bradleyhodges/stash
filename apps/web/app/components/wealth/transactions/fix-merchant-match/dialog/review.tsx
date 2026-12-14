"use client";

import { Button } from "@repo/design-system/components/button";
import { Checkbox } from "@repo/design-system/components/checkbox";
import { IconPhoto } from "@tabler/icons-react";
import { type JSX, useId } from "react";
import type { MerchantCorrectionPreview } from "@/lib/transactions/merchant-correction";
import { fromMinorUnits } from "@/lib/transactions/money";
import { dateLabel, money } from "@/lib/wealth/format";

/** Presents the disclosure and applicable local changes before the user submits. */
export const MerchantReview = ({
    preview,
    loading,
    retry,
    reporting,
    sharingEnabled,
    share,
    similar,
    reviewed,
    logoName,
    previousMerchant,
    onShare,
    onSimilar,
    onReview,
}: {
    preview?: MerchantCorrectionPreview;
    loading: boolean;
    retry?: () => void;
    reporting: boolean;
    sharingEnabled: boolean;
    share: boolean;
    similar: boolean;
    reviewed: string[];
    logoName?: string;
    previousMerchant: string;
    onShare: (checked: boolean) => void;
    onSimilar: (checked: boolean) => void;
    onReview: (ids: string[]) => void;
}): JSX.Element => {
    const group = useId();
    const candidates = preview?.reviewableTransactions ?? [];
    const visible = similar
        ? candidates.filter((row) => !row.automatic)
        : candidates;

    return (
        <>
            {loading && <p role="status">Preparing transaction review…</p>}

            {retry && (
                <Button type="button" onClick={retry}>
                    Retry transaction review
                </Button>
            )}

            {sharingEnabled && preview?.example && (
                <Consent
                    example={preview.example}
                    checked={share}
                    onChange={onShare}
                    required={reporting}
                    logoName={logoName}
                    previousMerchant={previousMerchant}
                />
            )}

            {reporting && preview && !sharingEnabled && (
                <p role="status">
                    This transaction cannot be shared as an example.
                </p>
            )}

            {reporting && preview && preview.similarCount > 0 && (
                <label
                    htmlFor={group}
                    className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border border-kumo-line px-3"
                >
                    <Checkbox
                        id={group}
                        checked={similar}
                        onCheckedChange={(checked) => {
                            // Drop individual approvals that the bulk action now covers
                            if (checked)
                                onReview(
                                    candidates
                                        .filter(
                                            (row) =>
                                                !row.automatic &&
                                                reviewed.includes(row.id),
                                        )
                                        .map((row) => row.id),
                                );

                            onSimilar(checked === true);
                        }}
                    />
                    Also update {preview.similarCount} similar transactions on
                    this account
                </label>
            )}

            {reporting && visible.length > 0 && (
                <fieldset className="space-y-1 rounded-lg border border-kumo-line px-3 pb-3">
                    <legend className="px-1 text-sm font-medium">
                        Review similar transactions
                    </legend>

                    <p className="text-xs text-muted-foreground">
                        Choose any other transactions that belong to this
                        merchant.
                    </p>

                    {visible.map((other) => (
                        <label
                            key={other.id}
                            htmlFor={`${group}-${other.id}`}
                            className="flex min-h-11 cursor-pointer items-center gap-3 border-b border-kumo-line py-2 last:border-0"
                        >
                            <Checkbox
                                id={`${group}-${other.id}`}
                                checked={reviewed.includes(other.id)}
                                onCheckedChange={(checked) =>
                                    onReview(
                                        checked === true
                                            ? [...reviewed, other.id]
                                            : reviewed.filter(
                                                  (id) => id !== other.id,
                                              ),
                                    )
                                }
                            />

                            <span className="min-w-0">
                                <span className="block wrap-break-word">
                                    {other.currentMerchant ||
                                        other.merchantName ||
                                        other.description}
                                </span>

                                <span className="block truncate text-xs text-muted-foreground">
                                    {dateLabel(other.date)} ·{" "}
                                    {other.description}
                                </span>
                            </span>
                        </label>
                    ))}
                </fieldset>
            )}
        </>
    );
};

/** Show the exact minimized example the server will queue if authorised. */
const Consent = ({
    example,
    checked,
    onChange,
    required,
    logoName,
    previousMerchant,
}: {
    example: NonNullable<MerchantCorrectionPreview["example"]>;
    checked: boolean;
    onChange: (checked: boolean) => void;
    required: boolean;
    logoName?: string;
    previousMerchant: string;
}): JSX.Element => {
    const panel = useId();
    const amount = fromMinorUnits(
        Number(example.amountMinor),
        example.currency,
    );

    return (
        <div className="space-y-2 rounded-lg border border-kumo-line px-5 pt-3 pb-5">
            <label
                htmlFor={`${panel}-consent`}
                className="flex cursor-pointer items-center gap-3 py-2 font-medium"
            >
                <Checkbox
                    id={`${panel}-consent`}
                    checked={checked}
                    aria-describedby={panel}
                    onCheckedChange={(checked) => onChange(checked === true)}
                />
                Share this transaction example with Stash
                {required ? " (required to report)" : " (optional)"}
            </label>

            <div id={panel} className="space-y-4 text-xs text-muted-foreground">
                <p>
                    The following details will be shared with the Stash team to
                    help us match transactions to this merchant moving forward.
                    Confirm everything is correct before submitting.
                </p>

                <dl className="grid grid-cols-[minmax(5rem,auto)_1fr] gap-x-6 gap-y-2">
                    <dt>Amount</dt>

                    <dd className="text-foreground">
                        {amount === null
                            ? `${example.amountMinor} minor units`
                            : money(amount, example.currency)}{" "}
                        {example.currency}
                    </dd>

                    <dt>Description</dt>

                    <dd className="wrap-break-word text-foreground">
                        {example.description || "Unavailable"}
                    </dd>

                    <dt>Bank merchant</dt>

                    <dd className="wrap-break-word text-foreground">
                        {example.merchantName || "Unavailable"}
                    </dd>

                    {example.previousMerchantId && (
                        <>
                            <dt>Previous match</dt>

                            <dd className="wrap-break-word text-foreground">
                                {previousMerchant || "Saved catalogue merchant"}
                            </dd>
                        </>
                    )}

                    {required && logoName && (
                        <>
                            <dt>Logo</dt>

                            <dd className="wrap-break-word text-foreground">
                                <IconPhoto
                                    stroke={2}
                                    className="mr-1 inline size-3.5 opacity-60"
                                />
                                {logoName}
                            </dd>
                        </>
                    )}
                </dl>
            </div>
        </div>
    );
};
