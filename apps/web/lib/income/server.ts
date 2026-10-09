import "server-only";
import {
    createSupabaseServiceClient,
    type Database,
    type Json,
} from "@repo/database";
import { WealthAccessError } from "../wealth/security";
import { reportWealthFailure } from "../wealth/server";
import { incomeReceiptsSchema, incomeStateSchema } from "./schemas";
import type {
    IncomeCommand,
    IncomeReceipts,
    IncomeResult,
    IncomeState,
} from "./types";

type IncomeRpcArgs = Pick<
    Database["public"]["Functions"],
    "income_state" | "income_receipts" | "income_command"
>;
/** Executes only the generated, service-only income RPC contract with a bounded timeout. */
async function callIncome<Name extends keyof IncomeRpcArgs>(
    name: Name,
    args: IncomeRpcArgs[Name]["Args"],
): Promise<Json> {
    const db = await createSupabaseServiceClient();
    const { data, error } = await db
        .rpc(name, args)
        .abortSignal(AbortSignal.timeout(15_000));
    if (error) {
        if (error.code === "P0001" && safeErrors.has(error.message))
            throw new WealthAccessError(
                error.message,
                error.message.startsWith("Too many") ? 429 : 409,
            );
        if (["23514", "23502", "22003", "22P02"].includes(error.code))
            throw new WealthAccessError(
                "Check the income fields and amounts",
                400,
            );
        reportWealthFailure(name, error.code);
        throw new WealthAccessError(
            "Income is temporarily unavailable. Retry the same request",
            503,
        );
    }
    if (data === null)
        throw new WealthAccessError("Income data could not be verified", 503);
    return data;
}
const safeErrors = new Set([
    "Employer is unavailable",
    "Income amount is invalid",
    "Reduce the number of transaction rules before continuing",
    "Employer details are invalid",
    "Property is unavailable or uses another currency",
    "Income target is unavailable",
    "Provider scope is unavailable",
    "Receipt is unavailable",
    "Bank account is unavailable",
    "Bank account uses another currency",
    "Income target currency or account does not match the receipt",
    "Income request key already used with different data",
    "Too many income updates",
    "Employment is unavailable",
    "Archive an income rule before creating another",
    "Income record is unavailable",
    "Narrow the date or currency filter to at most 10000 receipts",
    "Archive income rules to keep at most 200 active records",
    "Income receipt filters are invalid",
    "Income pagination is invalid",
    "Week start is invalid",
]);
export async function readIncomeState(
    userId: string,
    page = 1,
    limit = 100,
): Promise<IncomeState> {
    const data = await callIncome("income_state", {
        p_user: userId,
        p_page: page,
        p_limit: limit,
    });
    const parsed = incomeStateSchema.safeParse(data);
    if (!parsed.success) {
        reportWealthFailure("income_state_response");
        throw new WealthAccessError(
            "Income settings need attention before they can be displayed",
            503,
        );
    }
    return parsed.data;
}
export async function readIncomeReceipts(
    userId: string,
    query: {
        from: string;
        to: string;
        provider: "bank" | "stripe";
        currency?: string;
        mode: "live" | "test";
        page: number;
        limit: number;
    },
): Promise<IncomeReceipts> {
    const data = await callIncome("income_receipts", {
        p_user: userId,
        p_from: query.from,
        p_to: query.to,
        p_provider: query.provider,
        p_currency: query.currency,
        p_page: query.page,
        p_limit: query.limit,
        p_mode: query.mode,
    });
    const parsed = incomeReceiptsSchema.safeParse(data);
    if (!parsed.success) {
        reportWealthFailure("income_receipt_response");
        throw new WealthAccessError(
            "Income receipts could not be verified",
            503,
        );
    }
    return parsed.data;
}
export async function executeIncomeCommand(
    userId: string,
    command: IncomeCommand,
): Promise<IncomeResult> {
    const data = await callIncome("income_command", {
        p_user: userId,
        p_command: command as unknown as Json,
    });
    if (
        typeof data !== "object" ||
        Array.isArray(data) ||
        data === null ||
        data.success !== true ||
        typeof data.id !== "string"
    )
        throw new WealthAccessError(
            "The income update could not be verified. Retry the same request",
            503,
        );
    return { success: true, id: data.id };
}
