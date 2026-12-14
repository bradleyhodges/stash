"use client";

import type {
    CategoryCommand,
    CategoryGroup,
    CategoryItem,
} from "@repo/shared/transactions/categories";
import { type ReactElement, useState } from "react";
import { EntryDialog } from "../../../../wealth/forms/entry-dialog";
import { Field } from "../../../../wealth/forms/field";
import { ListSelectField } from "../../../../wealth/forms/select-field";
import { type Appearance, IconPicker } from "../picker";
import { CategoryColorPicker } from "./color-picker";

export type Edit =
    | { action: "add"; parentId: string | null }
    | { action: "edit" | "delete"; item: CategoryItem }
    | {
          action: "link";
          item: CategoryItem;
          source: CategoryItem["sources"][number];
      };

type Props = {
    edit: Edit;
    groups: CategoryGroup[];
    close: () => void;
    save: (command: CategoryCommand) => Promise<CategoryGroup[]>;
};

/** Mounts a single editor for the selected row so long lists have no hidden forms. */
export const CategoryDialog = ({
    edit,
    groups,
    close,
    save,
}: Props): ReactElement => {
    const existing = edit.action === "add" ? null : edit.item;
    const parentId = edit.action === "add" ? edit.parentId : edit.item.parentId;
    const group = parentId === null;
    const kind = group ? "group" : "category";
    const [appearance, setAppearance] = useState<Appearance>({
        icon:
            existing?.icon && /^\p{Extended_Pictographic}/u.test(existing.icon)
                ? existing.icon
                : null,
        tablerIcon: existing?.tablerIcon ?? null,
        colour: editorColour(existing?.colour),
    });
    const [parent, setParent] = useState(parentId);
    const [destination, setDestination] = useState<string | null>(null);

    // A linked deletion needs a destination of the same kind, even for an empty Redbark group
    if (edit.action === "delete" || edit.action === "link") {
        const { item } = edit;
        const redirect = edit.action === "link";
        const children =
            group &&
            groups.find((row) => row.id === item.id)?.categories.length;
        const required = Boolean(
            children || item.linked || item.sources.length,
        );
        const choices = (
            group ? groups : groups.flatMap((row) => row.categories)
        )
            .filter((row) => row.id !== item.id)
            .map((row) => ({ label: row.name, value: row.id }));

        return (
            <EntryDialog
                initiallyOpen
                onClose={close}
                dialogClassName="sm:max-w-md"
                title={
                    edit.action === "link"
                        ? `Move Redbark category “${edit.source.name}”`
                        : `Delete ${kind} “${item.name}”?`
                }
                submitLabel={redirect ? "Move category" : `Delete ${kind}`}
                submitDisabled={required && !destination}
                buttonStyle={redirect ? "primary" : "destructive"}
                onSubmit={() =>
                    edit.action === "link"
                        ? save({
                              action: "link",
                              sourceId: edit.source.id,
                              categoryId: destination ?? "",
                          })
                        : save({
                              action: "delete",
                              id: item.id,
                              replacementId: destination ?? undefined,
                          })
                }
            >
                <p className="text-base leading-5 text-muted-foreground">
                    {redirect
                        ? "Existing and future imports with this Redbark category will use the selected Stash category. Manual reviews and rules keep their assignments."
                        : !required
                          ? "This permanently removes the unused name from your preferences."
                          : group
                            ? "Move the categories and Redbark links to another group before removing this one."
                            : "Choose where to move the budget items, transactions, rules and Redbark links that use this category."}
                </p>

                {required &&
                    (choices.length ? (
                        <ListSelectField
                            label={group ? "Move to group" : "Move to category"}
                            name="destination"
                            items={choices}
                            value={destination}
                            onValueChange={setDestination}
                            required
                        />
                    ) : (
                        <p role="status">Add another {kind} first.</p>
                    ))}
            </EntryDialog>
        );
    }

    const inherited =
        editorColour(groups.find((row) => row.id === parent)?.colour) ??
        "#114df7";

    return (
        <EntryDialog
            initiallyOpen
            onClose={close}
            dialogClassName="sm:max-w-md"
            title={`${existing ? "Edit" : "Add"} ${kind}`}
            submitLabel={existing ? "Save changes" : `Add ${kind}`}
            onSubmit={(form) =>
                save({
                    action: "save",
                    id: existing?.id,
                    name: String(form.get("name") ?? ""),
                    parentId: group ? null : String(form.get("parent") ?? ""),
                    ...appearance,
                })
            }
        >
            <div className="flex items-start gap-3">
                {!group && (
                    <div className="grid gap-2">
                        <span className="text-sm font-medium">Icon</span>

                        <IconPicker
                            value={appearance}
                            onChange={setAppearance}
                        />

                        <input
                            type="hidden"
                            name="icon"
                            value={
                                appearance.tablerIcon ?? appearance.icon ?? ""
                            }
                        />
                    </div>
                )}

                <Field
                    label={group ? "Group name" : "Category name"}
                    name="name"
                    autoComplete="off"
                    containerClassName="min-w-0 flex-1"
                    defaultValue={existing?.name ?? ""}
                    required
                    maxLength={100}
                />
            </div>

            {!group && (
                <ListSelectField
                    name="parent"
                    label="Group"
                    value={parent}
                    onValueChange={setParent}
                    required
                    items={groups.map((row) => ({
                        value: row.id,
                        label: row.name,
                    }))}
                />
            )}

            <div className="flex flex-wrap items-center gap-3">
                <CategoryColorPicker
                    name="colour"
                    value={appearance.colour ?? inherited}
                    onValueChange={(value) =>
                        setAppearance({
                            ...appearance,
                            colour: value,
                        })
                    }
                />

                <button
                    type="button"
                    className="text-sm text-kumo-link hover:underline disabled:text-muted-foreground"
                    disabled={!appearance.colour}
                    onClick={() =>
                        setAppearance({ ...appearance, colour: null })
                    }
                >
                    {group ? "Use default colour" : "Use group colour"}
                </button>
            </div>
        </EntryDialog>
    );
};

/** Expand short imported hex values to the six digits accepted by the save command. */
const editorColour = (colour?: string | null): string | null => {
    if (!colour) return null;
    if (/^#[0-9a-f]{6}$/i.test(colour)) return colour;
    if (!/^#[0-9a-f]{3}$/i.test(colour)) return null;

    return colour.replace(/[0-9a-f]/gi, "$&$&");
};
