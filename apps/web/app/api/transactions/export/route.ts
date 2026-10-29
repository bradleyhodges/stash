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
const headers = {
    "Cache-Control": "private, no-store",
    Vary: "Cookie",
    "X-Content-Type-Options": "nosniff",
};

export async function GET(request: NextRequest) {
    try {
        const user = await requireWealthUser();
        const format = request.nextUrl.searchParams.get(
            "format",
        ) as TransactionExportFormat;
        const parsed = transactionFilters.safeParse(
            transactionQueryInput(request.nextUrl.searchParams),
        );
        if (!exportFormats.includes(format) || !parsed.success)
            return NextResponse.json(
                { error: "Choose a valid export format and filters" },
                { status: 400, headers },
            );
        const rows = await exportTransactions(
            user,
            privateTransactionFilters(parsed.data),
            request.signal,
        );
        const contentType = {
            csv: "text/csv",
            json: "application/json",
            txt: "text/plain",
        }[format];

        return new NextResponse(
            serializeTransactions(rows.map(publicTransaction), format),
            {
                headers: {
                    ...headers,
                    "Content-Type": `${contentType}; charset=utf-8`,
                    "Content-Disposition": `attachment; filename="transactions-${new Date().toISOString().slice(0, 10)}.${format}"`,
                },
            },
        );
    } catch (error) {
        if (error instanceof WealthAccessError || error instanceof DomainError)
            return NextResponse.json(
                { error: error.message },
                { status: error.status, headers },
            );
        reportWealthFailure("transactions_export", error);

        return NextResponse.json(
            { error: "Unable to export transactions. Please try again." },
            { status: 503, headers },
        );
    }
}
