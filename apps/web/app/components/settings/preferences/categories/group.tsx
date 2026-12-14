"use client";

import { useSortable } from "@dnd-kit/react/sortable";
import { Button } from "@repo/design-system/components/button";
import { cn } from "@repo/design-system/lib/utils";
import type {
    CategoryGroup,
    CategoryItem,
} from "@repo/shared/transactions/categories";
import {
    IconChevronDown,
    IconGripVertical,
    IconPencil,
    IconPlus,
    IconTrash,
} from "@tabler/icons-react";
import { useReducedMotion } from "motion/react";
import { type ReactElement, useState } from "react";
import { CategoryIcon } from "../../../wealth/shared/category-icon";
import type { Edit } from "./dialog";

type RowProps = {
    index: number;
    edit: (edit: Edit) => void;
    pending: boolean;
};

/** Keeps the group header available as a drop target when its children are collapsed. */
export const Group = ({
    group,
    index,
    edit,
    pending,
}: RowProps & { group: CategoryGroup }): ReactElement => {
    const [expanded, setExpanded] = useState(true);
    const reduced = useReducedMotion();
    const { ref, handleRef, isDragging, isDropTarget } = useSortable({
        id: group.id,
        type: "group",
        group: "groups",
        accept: ["group", "category"],
        collisionPriority: -1,
        index,
        disabled: pending,
        transition: reduced ? null : { duration: 160 },
        data: { label: group.name },
    });
    const count = group.categories.length;

    return (
        <section
            ref={ref}
            aria-label={group.name}
            className={cn(
                "min-w-0 rounded-lg border border-kumo-line bg-kumo-elevated",
                isDragging && "relative z-10 shadow-lg",
                isDropTarget && "border-primary",
            )}
        >
            <div className="flex flex-wrap items-center gap-1 rounded-lg bg-kumo-base px-2 py-2 sm:gap-2 sm:pr-3">
                <Grip
                    label={`${group.name} group`}
                    handleRef={handleRef}
                    disabled={pending}
                />

                <h3 className="min-w-0 flex-1">
                    <button
                        type="button"
                        aria-expanded={expanded}
                        onClick={() => setExpanded(!expanded)}
                        className="flex min-h-9 w-full items-center gap-2 text-left text-base font-semibold"
                    >
                        <Chevron expanded={expanded} />

                        <CategoryIcon
                            category={{ colour: group.colour ?? "#114df7" }}
                        />

                        <span className="min-w-0 wrap-anywhere">
                            {group.name}
                        </span>

                        <span className="hidden shrink-0 text-sm font-normal text-muted-foreground sm:inline">
                            {count} {count === 1 ? "category" : "categories"}
                        </span>
                    </button>
                </h3>

                <Button
                    type="button"
                    size="sm"
                    className="h-8 gap-1 px-2.5 text-sm max-sm:w-9"
                    disabled={pending}
                    aria-label={`Add category to ${group.name}`}
                    icon={<IconPlus className="size-4" />}
                    onClick={() => {
                        setExpanded(true);
                        edit({ action: "add", parentId: group.id });
                    }}
                >
                    <span className="max-sm:sr-only">Add category</span>
                </Button>

                <Actions item={group} edit={edit} pending={pending} />
            </div>

            {expanded && (
                <div className="space-y-2 border-t border-kumo-line p-2 sm:p-3">
                    {!count && (
                        <p className="px-2 py-3 text-sm text-muted-foreground">
                            Add a category or drag one here.
                        </p>
                    )}

                    {group.categories.map((item, position) => (
                        <CategoryRow
                            key={item.id}
                            item={item}
                            colour={group.colour}
                            index={position}
                            edit={edit}
                            pending={pending}
                        />
                    ))}
                </div>
            )}
        </section>
    );
};

/** Expands only mapped rows and shows the actual Redbark user categories, never bank codes. */
const CategoryRow = ({
    item,
    colour,
    index,
    edit,
    pending,
}: RowProps & {
    item: CategoryItem;
    colour: string | null;
}): ReactElement => {
    const [expanded, setExpanded] = useState(false);
    const reduced = useReducedMotion();
    const { ref, handleRef, isDragging, isDropTarget } = useSortable({
        id: item.id,
        index,
        type: "category",
        accept: ["category"],
        group: item.parentId ?? undefined,
        disabled: pending,
        transition: reduced ? null : { duration: 160 },
        data: { label: item.name, parentId: item.parentId },
    });
    const count = item.sources.length;

    return (
        <div
            ref={ref}
            className={cn(
                "min-w-0 rounded-md border border-kumo-line bg-kumo-base shadow-xs",
                isDragging && "relative z-10 shadow-lg",
                isDropTarget &&
                    !isDragging &&
                    "border-t-primary shadow-[0_-1px_0_var(--primary)]",
            )}
        >
            <div className="flex min-h-11 items-center gap-1 px-1 py-1 sm:gap-2 sm:px-2">
                <Grip
                    label={`${item.name} category`}
                    handleRef={handleRef}
                    disabled={pending}
                />

                <button
                    type="button"
                    className="flex min-h-8 min-w-0 flex-1 items-center gap-2 rounded-sm text-left hover:text-primary"
                    aria-expanded={count ? expanded : undefined}
                    disabled={!count && pending}
                    onClick={() =>
                        count
                            ? setExpanded(!expanded)
                            : edit({ action: "edit", item })
                    }
                >
                    {count > 0 ? (
                        <Chevron expanded={expanded} />
                    ) : (
                        <span className="w-4 shrink-0" />
                    )}

                    <CategoryIcon
                        category={{
                            ...item,
                            colour: item.colour ?? colour ?? "#114df7",
                        }}
                        className="size-4.5"
                    />

                    <span className="min-w-0 text-base font-medium wrap-anywhere">
                        {item.name}
                    </span>

                    {count > 0 && (
                        <span className="ml-auto hidden shrink-0 pr-2 text-sm text-muted-foreground sm:inline">
                            {count} Redbark{" "}
                            {count === 1 ? "category" : "categories"}
                        </span>
                    )}
                </button>

                <Actions item={item} edit={edit} pending={pending} />
            </div>

            {expanded && count > 0 && (
                <ul className="divide-y divide-kumo-line border-t border-kumo-line px-3 sm:pl-16">
                    {item.sources.map((source) => (
                        <li
                            key={source.id}
                            className="flex items-center justify-between gap-3 py-2"
                        >
                            <span className="min-w-0 text-sm wrap-anywhere">
                                <span className="mr-2 text-muted-foreground">
                                    Redbark
                                </span>

                                {source.name}
                            </span>

                            <Button
                                size="sm"
                                variant="secondary"
                                className="h-8 shrink-0 text-sm"
                                disabled={pending}
                                aria-label={`Move Redbark category ${source.name}`}
                                onClick={() =>
                                    edit({ action: "link", item, source })
                                }
                            >
                                Move to…
                            </Button>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
};

/** Separates keyboard sorting from each row's disclosure and edit buttons. */
const Grip = ({
    label,
    handleRef,
    disabled,
}: {
    label: string;
    handleRef: ReturnType<typeof useSortable>["handleRef"];
    disabled: boolean;
}): ReactElement => (
    <Button
        ref={handleRef}
        type="button"
        shape="square"
        variant="ghost"
        size="sm"
        aria-label={`Move ${label}`}
        className="size-8 cursor-grab touch-none text-muted-foreground active:cursor-grabbing"
        disabled={disabled}
        icon={<IconGripVertical className="size-4" />}
    />
);

/** Indicates whether a group or a list of Redbark links is open. */
const Chevron = ({ expanded }: { expanded: boolean }): ReactElement => (
    <IconChevronDown
        aria-hidden="true"
        className={cn(
            "size-4 shrink-0 text-muted-foreground motion-safe:transition-transform",
            !expanded && "-rotate-90",
        )}
    />
);

/** Names the object and level so identically named groups and leaves remain distinguishable. */
const Actions = ({
    item,
    edit,
    pending,
}: Pick<RowProps, "edit" | "pending"> & {
    item: CategoryItem;
}): ReactElement => (
    <div className="flex shrink-0 items-center gap-0.5">
        <Button
            type="button"
            shape="square"
            variant="ghost"
            size="sm"
            className="size-8 text-muted-foreground"
            aria-label={`Edit ${item.name} ${item.parentId ? "category" : "group"}`}
            disabled={pending}
            icon={<IconPencil className="size-4" />}
            onClick={() => edit({ action: "edit", item })}
        />

        <Button
            type="button"
            shape="square"
            variant="ghost"
            size="sm"
            className="size-8 text-muted-foreground hover:text-destructive"
            aria-label={`Delete ${item.name} ${item.parentId ? "category" : "group"}`}
            disabled={pending}
            icon={<IconTrash className="size-4" />}
            onClick={() => edit({ action: "delete", item })}
        />
    </div>
);
