"use client";

import { move } from "@dnd-kit/helpers";
import { DragDropProvider, type DragEndEvent } from "@dnd-kit/react";
import { Button } from "@repo/design-system/components/button";
import { IconPlus } from "@tabler/icons-react";
import { type ReactElement, useState } from "react";
import { useCategories, useCategoryCommand } from "@/lib/wealth/categories";
import { LoadState, RefreshNotice } from "../../../wealth/shared/load-state";
import { CategoryDialog, type Edit } from "./dialog";
import { Group } from "./group";

/** Edits the owner's shared catalogue and displays provider links beneath their destination. */
export const Categories = (): ReactElement => {
    const query = useCategories();
    const mutation = useCategoryCommand();
    const [edit, setEdit] = useState<Edit | null>(null);
    const groups = query.data;

    if (!groups)
        return (
            <LoadState
                label="Loading categories…"
                error={query.error}
                retry={() => void query.refetch()}
            />
        );

    /** Sends the moved identity and destination only, leaving concurrent additions intact. */
    const drop = (event: DragEndEvent): void => {
        const { source, target } = event.operation;
        if (event.canceled || !target || !source || mutation.isPending) return;
        const id = String(source.id);

        // Sort groups separately so a category can never become a top-level item
        if (source.type === "group") {
            const order = groups.map((row) => row.id);
            const index = move(order, event).indexOf(id);
            if (index >= 0 && order[index] !== id)
                mutation.mutate({ action: "move", id, parentId: null, index });
            return;
        }

        // Use the destination row when crossing groups, or append on an empty group header
        const group = groups.find(
            (row) => row.id === target.id || row.id === target.data.parentId,
        );
        if (!group) return;

        const order = group.categories.map((item) => item.id);
        const index =
            target.type === "group"
                ? order.length
                : order.includes(id)
                  ? move(order, event).indexOf(id)
                  : order.indexOf(String(target.id));
        if (index >= 0 && order[index] !== id)
            mutation.mutate({ action: "move", id, parentId: group.id, index });
    };

    return (
        <div className="min-w-0 space-y-4" aria-busy={mutation.isPending}>
            <div className="flex flex-wrap items-start justify-between gap-3 pb-1">
                <div className="min-w-0 flex-1">
                    <h2 className="text-lg font-semibold">Categories</h2>

                    <p className="mt-1 max-w-xl text-sm leading-5 text-muted-foreground">
                        Changes apply to your budget, transactions, rules and
                        insights. They stay in Stash.
                    </p>
                </div>

                <Button
                    variant="primary"
                    icon={IconPlus}
                    disabled={mutation.isPending}
                    onClick={() => setEdit({ action: "add", parentId: null })}
                >
                    Add group
                </Button>
            </div>

            <RefreshNotice
                error={query.error}
                isFetching={query.isFetching}
                retry={() => void query.refetch()}
            />

            {!edit && mutation.error && (
                <p role="alert" className="text-sm text-destructive">
                    {mutation.error.message}
                </p>
            )}

            {groups.length === 0 && (
                <p className="text-base">
                    Add a group to start organising your categories.
                </p>
            )}

            <DragDropProvider
                onDragOver={(event) => {
                    // Let React reparent the row after saving. Moving it between DOM parents
                    // during the drag leaves the original group unable to unmount its child
                    const { source, target } = event.operation;
                    if (
                        source?.type === "category" &&
                        source.data.parentId !== target?.data.parentId
                    )
                        event.preventDefault();
                }}
                onDragEnd={drop}
            >
                {groups.map((group, index) => (
                    <Group
                        key={group.id}
                        group={group}
                        index={index}
                        edit={setEdit}
                        pending={mutation.isPending}
                    />
                ))}
            </DragDropProvider>

            {edit && (
                <CategoryDialog
                    edit={edit}
                    groups={groups}
                    save={mutation.mutateAsync}
                    close={() => {
                        mutation.reset();
                        setEdit(null);
                    }}
                />
            )}
        </div>
    );
};
