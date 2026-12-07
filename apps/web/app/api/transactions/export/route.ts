import { DomainError } from "@repo/database/query";
import {
    privateTransactionFilters,
    publicTransaction,
} from "@repo/database/records/wire/transactions";
import { transactionQueryInput } from "@repo/database/transactions/filters";
import { type NextRequest, NextResponse } from "next/server";
import {
    exportFormats,
    serializeTransactions,
    type TransactionExportFormat,
} from "@/lib/transactions/export";
import { transactionFilters } from "@/lib/transactions/schemas";
import { exportTransactions } from "@/lib/transactions/server";
import { WealthAccessError } from "@/lib/wealth/security";
import { reportWealthFailure, requireWealthUser } from "@/lib/wealth/server";

export const runtime = "nodejs";

const PRIVATE_HEADERS = {
    "Cache-Control": "private, no-store",
    Vary: "Cookie",
    "X-Content-Type-Options": "nosniff",
};

const EXPORT_CONTENT_TYPES = {
    csv: "text/csv",
    json: "application/json",
    txt: "text/plain",
} satisfies Record<TransactionExportFormat, string>;

/**
 * Exports matching transactions for the signed-in owner in a supported attachment format.
 *
 * @param request - The request selecting a format and transaction filters.
 *
 * @returns A private attachment with public identifiers or a safe error.
 */
export const GET = async (request: NextRequest): Promise<NextResponse> => {
    try {
        const user = await requireWealthUser();

        // Use an allowlisted format and the same filter schema as the transaction list
        const requestedFormat = request.nextUrl.searchParams.get("format");
        const parsed = transactionFilters.safeParse(
            transactionQueryInput(request.nextUrl.searchParams),
        );
        const format = exportFormats.find(
            (candidate) => candidate === requestedFormat,
        );
        if (!format || !parsed.success)
            return NextResponse.json(
                { error: "Choose a valid export format and filters" },
                { status: 400, headers: PRIVATE_HEADERS },
            );

        // Export the same public transaction shape without exposing storage identifiers
        const rows = await exportTransactions(
            user,
            privateTransactionFilters(parsed.data),
            request.signal,
        );
        const contentType = EXPORT_CONTENT_TYPES[format];

        return new NextResponse(
            serializeTransactions(rows.map(publicTransaction), format),
            {
                headers: {
                    ...PRIVATE_HEADERS,
                    "Content-Type": `${contentType}; charset=utf-8`,
                    "Content-Disposition": `attachment; filename="transactions-${new Date().toISOString().slice(0, 10)}.${format}"`,
                },
            },
        );
    } catch (error) {
        if (error instanceof WealthAccessError || error instanceof DomainError)
            return NextResponse.json(
                { error: error.message },
                { status: error.status, headers: PRIVATE_HEADERS },
            );

        reportWealthFailure("transactions_export", error);

        return NextResponse.json(
            { error: "Unable to export transactions. Please try again." },
            { status: 503, headers: PRIVATE_HEADERS },
        );
    }
};
