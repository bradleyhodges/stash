import {
    type PayeeCommand,
    payeeNameSchema,
} from "@repo/shared/payees/schemas";
import type { PayeeList } from "@repo/shared/payees/types";
import {
    fromPublicId,
    publicIdSchema,
    toPublicId,
} from "@repo/shared/records/identifiers";
import { z } from "zod/v4";

export const publicPayeeCommandSchema = z.discriminatedUnion("action", [
    z.strictObject({
        action: z.literal("merge"),
        id: publicIdSchema("payee"),
        targetId: publicIdSchema("payee"),
        expectedItemCount: z.number().int().nonnegative().max(1_000_000),
    }),
    z.strictObject({ action: z.literal("create"), name: payeeNameSchema }),
    z.strictObject({
        action: z.literal("rename"),
        id: publicIdSchema("payee"),
        name: payeeNameSchema,
    }),
    z.strictObject({
        action: z.literal("archive"),
        id: publicIdSchema("payee"),
    }),
    z.strictObject({
        action: z.literal("restore"),
        id: publicIdSchema("payee"),
    }),
    z.strictObject({
        action: z.literal("delete"),
        id: publicIdSchema("payee"),
    }),
]);

/** Converts public payee references to the stored IDs accepted by the repository. */
export const privatePayeeCommand = (command: PayeeCommand): PayeeCommand => {
    if (command.action === "merge")
        return {
            ...command,
            id: fromPublicId("payee", command.id),
            targetId: fromPublicId("payee", command.targetId),
        };

    return command.action === "create"
        ? command
        : { ...command, id: fromPublicId("payee", command.id) };
};

/** Converts each stored payee ID to the public identifier for the list API. */
export const publicPayeeList = (list: PayeeList): PayeeList => ({
    ...list,
    payees: list.payees.map((payee) => ({
        ...payee,
        id: toPublicId("payee", payee.id),
    })),
});
