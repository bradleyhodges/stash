import type { IncomeReceipt } from "./types";

export type ReceiptPeriod = "month" | "previous-month" | "90-days" | "custom";
export type ReceiptReview = "all" | "review" | "matched";
const dateString = (date: Date) => date.toISOString().slice(0, 10);

/** Calendar-only date arithmetic avoids timezone and daylight-saving shifts. */
export function receiptPeriod(
    period: Exclude<ReceiptPeriod, "custom">,
    today: string,
) {
    const end = new Date(`${today}T12:00:00Z`);
    const start = new Date(end);
    if (period === "month") start.setUTCDate(1);
    if (period === "previous-month") {
        end.setUTCDate(0);
        start.setUTCDate(1);
        start.setUTCMonth(start.getUTCMonth() - 1);
    }
    if (period === "90-days") start.setUTCDate(start.getUTCDate() - 89);

    return { from: dateString(start), to: dateString(end) };
}

/** Review filters apply only to the loaded page and do not alter period totals. */
export function filterReceipts(
    receipts: IncomeReceipt[],
    search: string,
    review: ReceiptReview,
) {
    const needle = search.trim().toLocaleLowerCase();

    return receipts.filter((receipt) => {
        const needsReview =
            receipt.classification === "unassigned" ||
            receipt.classification === "ambiguous";
        const matched =
            receipt.classification === "manual" ||
            receipt.classification === "automatic";

        return (
            (review === "all" ||
                (review === "review" ? needsReview : matched)) &&
            (!needle ||
                [
                    receipt.description,
                    receipt.accountName,
                    receipt.targetName,
                    receipt.customerId,
                ].some((value) => value?.toLocaleLowerCase().includes(needle)))
        );
    });
}

export function receiptKey(receipt: IncomeReceipt) {
    const source = receipt.source;

    return [
        source.provider,
        source.connectionId,
        source.provider === "bank" ? source.accountId : "",
        source.transactionId,
    ].join(":");
}
