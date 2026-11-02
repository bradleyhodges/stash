import "server-only";

import { readIncomeState as readState } from "@repo/database/income/read";
import {
    type ReceiptQuery,
    readIncomeReceipts as readReceipts,
} from "@repo/database/income/receipts";
import {
    incomeReceiptsSchema,
    incomeStateSchema,
} from "@repo/database/income/schemas";
import { writeIncome } from "@repo/database/income/write";
import { DomainError } from "@repo/database/query";
import {
    privateIncomeCommand,
    publicIncomeReceipts,
    publicIncomeResult,
    publicIncomeState,
} from "@repo/database/records/wire/income";

import { WealthAccessError } from "../wealth/security";
import { reportWealthFailure } from "../wealth/server";
import { incomeCommandSchema } from "./schemas";
import type {
    IncomeCommand,
    IncomeReceipts,
    IncomeResult,
    IncomeState,
} from "./types";

/** Boundary diagnostics omit query text, request bodies and financial values. */
async function incomeOperation<T>(
    name: string,
    work: () => Promise<T>,
): Promise<T> {
    try {
        return await work();
    } catch (error) {
        if (error instanceof WealthAccessError) throw error;
        if (error instanceof DomainError)
            throw new WealthAccessError(error.message, error.status);
        const code =
            error &&
            typeof error === "object" &&
            "code" in error &&
            typeof error.code === "string"
                ? error.code
                : "unknown";
        if (["23514", "23502", "22003", "22P02"].includes(code))
            throw new WealthAccessError(
                "Check the income fields and amounts",
                400,
            );
        reportWealthFailure(name, error);
        throw new WealthAccessError(
            "Income is temporarily unavailable. Retry the same request",
            503,
        );
    }
}
export async function readIncomeState(
    user: string,
    page = 1,
    limit = 100,
): Promise<IncomeState> {
    return incomeOperation("income_state", async () => {
        const parsed = incomeStateSchema.safeParse(
            await readState(user, page, limit),
        );
        if (!parsed.success) {
            reportWealthFailure("income_state_response", parsed.error, {
                user,
                page,
                limit,
            });
            throw new WealthAccessError(
                "Income settings need attention before they can be displayed",
                503,
            );
        }

        return publicIncomeState(parsed.data);
    });
}
export async function readIncomeReceipts(
    user: string,
    query: ReceiptQuery,
): Promise<IncomeReceipts> {
    return incomeOperation("income_receipts", async () => {
        const parsed = incomeReceiptsSchema.safeParse(
            await readReceipts(user, query),
        );
        if (!parsed.success) {
            reportWealthFailure("income_receipt_response", parsed.error, {
                user,
                query,
            });
            throw new WealthAccessError(
                "Income receipts could not be verified",
                503,
            );
        }

        return publicIncomeReceipts(parsed.data);
    });
}
export async function executeIncomeCommand(
    user: string,
    command: IncomeCommand,
): Promise<IncomeResult> {
    return incomeOperation("income_command", async () => {
        const parsed = incomeCommandSchema.safeParse(command);
        if (!parsed.success)
            throw new WealthAccessError(
                "Check the income fields and identifiers",
                400,
            );
        const result = await writeIncome(
            user,
            privateIncomeCommand(parsed.data),
        );

        return publicIncomeResult(parsed.data, result);
    });
}
