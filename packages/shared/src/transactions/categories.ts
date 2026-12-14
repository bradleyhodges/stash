import { z } from "zod";
import { fromPublicId, publicIdSchema } from "../records/identifiers";

const categoryId = publicIdSchema("category").transform((id) =>
    fromPublicId("category", id),
);
const label = z
    .string()
    .trim()
    .min(1)
    .max(100)
    .refine((value) => !/\p{Cc}/u.test(value));
const symbol = z
    .string()
    .max(64)
    .regex(/^Icon[A-Za-z0-9]+$/);

export const categoryCommand = z.discriminatedUnion("action", [
    z.strictObject({
        action: z.literal("save"),
        id: categoryId.optional(),
        parentId: categoryId.nullable(),
        name: label,
        colour: z
            .string()
            .regex(/^#[0-9a-f]{6}$/i)
            .nullable(),
        tablerIcon: symbol.nullable(),
        icon: z
            .string()
            .max(32)
            .regex(
                /^\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier}|\u200D\p{Extended_Pictographic})*$/u,
            )
            .nullable(),
    }),
    z.strictObject({
        action: z.literal("move"),
        id: categoryId,
        parentId: categoryId.nullable(),
        index: z.number().int().nonnegative(),
    }),
    z.strictObject({
        action: z.literal("delete"),
        id: categoryId,
        replacementId: categoryId.optional(),
    }),
    z.strictObject({
        action: z.literal("link"),
        sourceId: categoryId,
        categoryId,
    }),
]);

export type CategoryCommand = z.input<typeof categoryCommand>;

export type CategoryItem = {
    id: string;
    name: string;
    parentId: string | null;
    colour: string | null;
    tablerIcon: string | null;
    icon: string | null;
    linked: boolean;
    sources: { id: string; name: string }[];
};

export type CategoryGroup = CategoryItem & { categories: CategoryItem[] };
