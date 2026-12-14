"use client";

import { Button } from "@repo/design-system/components/button";
import type { Payee } from "@repo/shared/payees/types";
import { type ReactElement, useState } from "react";
import {
    usePayeeCommand,
    usePayeeSearch,
    usePayees,
} from "@/lib/wealth/payees";
import { EntryDialog } from "../forms/entry-dialog";
import { Field } from "../forms/field";
import { ListSelectField } from "../forms/select-field";
import { LoadState } from "../shared/load-state";

/** Consolidation moves references atomically and keeps the old name in the archive. */
export const MergePayeeDialog = ({ payee }: { payee: Payee }): ReactElement => {
    const save = usePayeeCommand();
    const [open, setOpen] = useState(false);
    const [search, setSearch] = useState("");
    const [target, setTarget] = useState<Payee | null>(null);
    const query = usePayees(
        { search: usePayeeSearch(search), limit: 30 },
        open,
    );

    // Keep the chosen destination visible while the search results change
    const choices = (query.data?.payees ?? []).filter(
        (item) => item.id !== payee.id,
    );
    if (target && !choices.some((item) => item.id === target.id))
        choices.unshift(target);

    return (
        <EntryDialog
            title={`Merge ${payee.name}`}
            description="Choose the payee you want to keep. Its name will appear on all linked budget items."
            submitLabel="Merge payees"
            submitDisabled={!target || Boolean(query.error) || query.isFetching}
            trigger={
                <Button
                    variant="secondary"
                    className="min-h-11"
                    aria-label={`Merge ${payee.name}`}
                >
                    Merge
                </Button>
            }
            onOpen={() => {
                setOpen(true);
                setSearch("");
                setTarget(null);
            }}
            onClose={() => setOpen(false)}
            onSubmit={() => {
                if (!target) throw new Error("Choose the payee to keep");

                // Let the server reject a merge if the reviewed link count has changed
                return save({
                    action: "merge",
                    id: payee.id,
                    targetId: target.id,
                    expectedItemCount: payee.budgetItemCount,
                });
            }}
        >
            <Field
                label="Find a payee"
                type="search"
                value={search}
                maxLength={160}
                onChange={(event) => setSearch(event.target.value)}
            />

            <ListSelectField
                label="Payee to keep"
                value={target?.id ?? null}
                onValueChange={(id) =>
                    setTarget(choices.find((item) => item.id === id) ?? null)
                }
                items={choices.map((item) => ({
                    value: item.id,
                    label: item.name,
                }))}
            />

            {!query.data || query.error ? (
                <LoadState
                    label="Loading matching payees…"
                    error={query.error}
                    retry={() => void query.refetch()}
                >
                    <p className="text-sm">Matching payees</p>
                </LoadState>
            ) : !choices.length ? (
                <p className="text-sm text-kumo-subtle">
                    No other active payees match. Try a different name, or
                    restore an archived payee first.
                </p>
            ) : null}

            {query.data?.pagination.hasMore && (
                <p className="text-sm text-kumo-subtle">
                    Keep typing to narrow the matches.
                </p>
            )}

            <p className="text-sm text-kumo-subtle">
                {payee.budgetItemCount}{" "}
                {payee.budgetItemCount === 1
                    ? "budget item will"
                    : "budget items will"}{" "}
                move{target ? ` to ${target.name}` : " to the chosen payee"}.{" "}
                {payee.name} will be archived. Restoring it later will not move
                those items back. Payment amounts and matching rules stay the
                same.
            </p>
        </EntryDialog>
    );
};
