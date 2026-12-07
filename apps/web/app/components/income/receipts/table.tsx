import {
    Table,
    TableBody,
    TableHead,
    TableHeader,
    TableRow,
} from "@repo/design-system/components/table";
import type { ReactElement } from "react";
import { receiptKey } from "@/lib/income/receipt-view";
import type { IncomeReceipt, IncomeState } from "@/lib/income/types";
import { ReceiptRow } from "./row";

export const ReceiptsTable = ({
    rows,
    state,
}: {
    rows: IncomeReceipt[];
    state: IncomeState;
}): ReactElement => {
    return (
        <Table>
            <TableHeader>
                <TableRow>
                    <TableHead>Receipt</TableHead>

                    <TableHead>Income source</TableHead>

                    <TableHead className="text-right">Gross</TableHead>

                    <TableHead className="text-right">Net</TableHead>
                </TableRow>
            </TableHeader>

            <TableBody>
                {rows.map((row) => (
                    <ReceiptRow key={receiptKey(row)} row={row} state={state} />
                ))}
            </TableBody>
        </Table>
    );
};
