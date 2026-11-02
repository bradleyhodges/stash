import { z } from "zod/v4";

import {
    fromPublicId,
    publicIdSchema,
    toPublicId,
} from "../records/identifiers";
import { type PayeeCommand, payeeNameSchema } from "./schemas";
import type { PayeeList } from "./types";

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
export function privatePayeeCommand(command: PayeeCommand): PayeeCommand {
    if (command.action === "merge")
        return {
            ...command,
            id: fromPublicId("payee", command.id),
            targetId: fromPublicId("payee", command.targetId),
        };

    return command.action === "create"
        ? command
        : { ...command, id: fromPublicId("payee", command.id) };
}
export function publicPayeeList(list: PayeeList): PayeeList {
    return {
        ...list,
        payees: list.payees.map((payee) => ({
            ...payee,
            id: toPublicId("payee", payee.id),
        })),
    };
}
