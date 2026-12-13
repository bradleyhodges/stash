import type { FlowPoint } from "@repo/database/transactions/cash-flow";
import { useMemo } from "react";
import { dateLabel } from "@/lib/wealth/format";

/** Use the same compact precision for axis ticks and the spending total. */
export const useFlowAmountFormatter = (currency: string): Intl.NumberFormat =>
    useMemo(
        () =>
            new Intl.NumberFormat("en-AU", {
                notation: "compact",
                style: "currency",
                currency,
                maximumFractionDigits: 1,
            }),
        [currency],
    );

/** Show only the dates included in the selection, even for a partial week or month. */
export const periodLabel = ({ date, end }: FlowPoint): string =>
    date === end ? dateLabel(date) : `${dateLabel(date)} – ${dateLabel(end)}`;
