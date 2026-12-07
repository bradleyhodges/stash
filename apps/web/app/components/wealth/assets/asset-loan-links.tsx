"use client";

import { Button } from "@repo/design-system/components/button";
import { Checkbox } from "@repo/design-system/components/checkbox";
import { useQuery } from "@tanstack/react-query";
import type { JSX } from "react";
import { useId, useState } from "react";
import { money, percent } from "@/lib/wealth/format";
import type { Liability } from "@/lib/wealth/types";
import { BankLogo } from "../shared/bank-logo";

/** Unavailable choices remain selected until explicitly removed; a partial page cannot clear a split. */
export const AssetLoanSelector = ({
    loans,
    initialIds,
    limit,
}: {
    loans: Liability[];
    initialIds: string[];
    limit: number;
}): JSX.Element => {
    const checkboxId = useId();
    const [selected, setSelected] = useState(initialIds);
    const selectedIds = new Set(selected);
    const available = new Map(loans.map((loan) => [loan.id, loan]));
    const selectedLoans = selected.map((id) => available.get(id));
    const known = selectedLoans.every(
        (loan) => loan && loan.effectiveBalance !== null,
    );
    const currencies = new Set(selectedLoans.map((loan) => loan?.currency));

    return (
        <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span className="font-medium">
                    {selected.length} of {limit} loans linked
                </span>

                {selected.length > 0 && known && currencies.size === 1 && (
                    <span className="tabular-nums">
                        Combined debt{" "}
                        {money(
                            selectedLoans.reduce(
                                (sum, loan) =>
                                    sum + (loan?.effectiveBalance ?? 0),
                                0,
                            ),
                            selectedLoans[0]?.currency,
                        )}
                    </span>
                )}
            </div>

            <div className="divide-y divide-kumo-line">
                {[
                    ...selected.filter((id) => !available.has(id)),
                    ...loans.map((loan) => loan.id),
                ].map((id) => {
                    const loan = available.get(id);
                    const checked = selectedIds.has(id);

                    return (
                        <label
                            htmlFor={`${checkboxId}-${id}`}
                            key={id}
                            className="flex min-h-16 cursor-pointer items-center gap-3 py-3 has-disabled:cursor-default has-disabled:opacity-50"
                        >
                            <Checkbox
                                id={`${checkboxId}-${id}`}
                                name="liabilityIds"
                                value={id}
                                checked={checked}
                                disabled={!checked && selected.length >= limit}
                                onCheckedChange={(checked) =>
                                    setSelected((ids) =>
                                        checked
                                            ? [...ids, id]
                                            : ids.filter((item) => item !== id),
                                    )
                                }
                                className="size-4 shrink-0 focus-visible:outline-2 focus-visible:outline-primary"
                            />

                            <span className="min-w-0 flex-1">
                                <span className="flex items-center gap-2 font-medium">
                                    <BankLogo src={loan?.bankLogo} />

                                    {loan?.name ?? "Previously linked loan"}
                                </span>

                                <span className="mt-0.5 block text-sm text-muted-foreground">
                                    {loan
                                        ? `${percent(loan.interestRate)} p.a. · ${loan.currency}`
                                        : "Details unavailable · kept unless you unlink it"}
                                </span>
                            </span>

                            {loan && (
                                <span className="shrink-0 tabular-nums">
                                    {money(
                                        loan.effectiveBalance,
                                        loan.currency,
                                    )}
                                </span>
                            )}
                        </label>
                    );
                })}
            </div>
        </div>
    );
};

export const AssetLoanLinks = ({
    loans,
    initialIds,
    limit,
}: {
    loans: Liability[];
    initialIds: string[];
    limit: number;
}): JSX.Element => {
    const query = useQuery<{ loans: Liability[] }>({
        queryKey: ["wealth", "loan-options"],
        queryFn: async ({ signal }) => {
            const response = await fetch("/api/wealth/loan-options", {
                signal,
                cache: "no-store",
            });
            if (!response.ok)
                throw new Error(
                    "Some loan choices could not be loaded. Existing links are kept.",
                );

            return response.json();
        },
        staleTime: 30_000,
        retry: false,
    });
    const choices = query.data?.loans ?? loans;

    return (
        <>
            {query.isError && (
                <div
                    role="alert"
                    className="flex flex-wrap items-center gap-2 text-sm"
                >
                    <span>{query.error.message}</span>

                    <Button
                        type="button"
                        variant="secondary"
                        onClick={() => void query.refetch()}
                    >
                        Retry
                    </Button>
                </div>
            )}

            {query.isPending && (
                <p role="status" className="text-sm text-muted-foreground">
                    Loading loan choices…
                </p>
            )}

            <AssetLoanSelector
                loans={choices}
                initialIds={initialIds}
                limit={limit}
            />

            {!choices.length && !query.isPending && (
                <p className="text-sm text-muted-foreground">
                    Add each loan portion in Liabilities, then link them here.
                </p>
            )}
        </>
    );
};
