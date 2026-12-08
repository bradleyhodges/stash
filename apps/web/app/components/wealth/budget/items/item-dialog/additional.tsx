import { TagInput } from "@repo/design-system/components/tag-input";
import { Textarea } from "@repo/design-system/components/textarea";
import type { JSX } from "react";
import { Field } from "../../../forms/field";

import type { BudgetItemFieldContext } from "./fields";

/** Edits payment behaviour and optional notes without changing the item's main amount or recurrence. */
export const BudgetAdditionalFields = ({
    item,
    update,
    setPendingTag,
}: Pick<
    BudgetItemFieldContext,
    "item" | "update" | "setPendingTag"
>): JSX.Element => (
    <>
        {" "}
        {item.budget && (
            <>
                <Field label="Description">
                    {(field) => (
                        <Textarea
                            {...field}
                            name="description"
                            maxLength={2000}
                            value={item.description ?? ""}
                            onChange={(event) =>
                                update({
                                    description: event.target.value,
                                })
                            }
                        />
                    )}
                </Field>

                <Field
                    label="Tags"
                    hint="Press Enter to add a tag. Up to 20 tags, 40 characters each."
                >
                    {(field) => (
                        <TagInput
                            {...field}
                            name="tags"
                            value={item.tags ?? []}
                            onValueChange={(tags) => update({ tags })}
                            onPendingChange={setPendingTag}
                            maxTags={20}
                            maxLength={40}
                        />
                    )}
                </Field>
            </>
        )}
    </>
);
