"use client";

import { Button } from "@repo/design-system/components/kumo/components/button";
import type { Payee } from "@repo/shared/payees/types";
import type { ReactElement } from "react";
import { usePayeeCommand } from "@/lib/wealth/payees";
import { EntryDialog } from "../forms/entry-dialog";
import { Field } from "../forms/field";

/** Saves a reusable payee name or renames an existing payee and its budget references. */
export const PayeeDialog = ({ payee }: { payee?: Payee }): ReactElement => {
    const save = usePayeeCommand();

    return (
        <EntryDialog
            title={payee ? "Rename payee" : "Add payee"}
            description={
                payee
                    ? "The new name will appear on every linked budget item."
                    : "Save a name to reuse when planning your budget."
            }
            submitLabel={payee ? "Save name" : "Add payee"}
            trigger={
                <Button
                    variant={payee ? "secondary" : "primary"}
                    className="min-h-11"
                    aria-label={payee ? `Rename ${payee.name}` : undefined}
                >
                    {payee ? "Rename" : "Add payee"}
                </Button>
            }
            onSubmit={(form) =>
                save(
                    payee
                        ? {
                              action: "rename",
                              id: payee.id,
                              name: String(form.get("name") ?? ""),
                          }
                        : {
                              action: "create",
                              name: String(form.get("name") ?? ""),
                          },
                )
            }
        >
            <Field
                label="Payee name"
                name="name"
                defaultValue={payee?.name ?? ""}
                required
                maxLength={160}
                autoComplete="off"
            />
        </EntryDialog>
    );
};

/** Archives or restores suggestions while preserving existing budget links. */
export const PayeeStatusDialog = ({
    payee,
}: {
    payee: Payee;
}): ReactElement => {
    const save = usePayeeCommand();
    const action = payee.archivedAt ? "restore" : "archive";

    return (
        <EntryDialog
            title={`${payee.archivedAt ? "Restore" : "Archive"} ${payee.name}`}
            description={
                payee.archivedAt
                    ? "This payee will be available for new budget items again."
                    : "Existing budget items keep this payee. It will be hidden from suggestions for new items."
            }
            submitLabel={payee.archivedAt ? "Restore payee" : "Archive payee"}
            trigger={
                <Button
                    variant="secondary"
                    className="min-h-11"
                    aria-label={`${payee.archivedAt ? "Restore" : "Archive"} ${payee.name}`}
                >
                    {payee.archivedAt ? "Restore" : "Archive"}
                </Button>
            }
            onSubmit={() => save({ action, id: payee.id })}
        >
            <p className="text-sm text-kumo-subtle">
                {payee.budgetItemCount} linked{" "}
                {payee.budgetItemCount === 1 ? "budget item" : "budget items"}.
            </p>
        </EntryDialog>
    );
};

/** Offers deletion only when the loaded payee has no linked budget items. */
export const DeletePayeeDialog = ({
    payee,
}: {
    payee: Payee;
}): ReactElement | null => {
    const save = usePayeeCommand();
    if (payee.budgetItemCount) return null;

    return (
        <EntryDialog
            title={`Delete ${payee.name}`}
            description="This payee is not linked to any budget items. Deleting it permanently removes the saved name."
            submitLabel="Delete payee"
            buttonStyle="destructive"
            trigger={
                <Button
                    variant="ghost"
                    className="min-h-11"
                    aria-label={`Delete ${payee.name}`}
                >
                    Delete
                </Button>
            }
            onSubmit={() => save({ action: "delete", id: payee.id })}
        >
            <p className="text-sm text-kumo-subtle">
                Archive the payee instead if you may want to use it again.
            </p>
        </EntryDialog>
    );
};
