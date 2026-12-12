"use client";

import { useRouter } from "next/navigation";
import type { JSX } from "react";
import type {
    Transaction,
    TransactionCategory,
} from "@/lib/transactions/types";
import { ReviewTransaction } from "./review-dialog";

export const TransactionRecordDialog = (props: {
    transaction: Transaction;
    categories: TransactionCategory[];
}): JSX.Element => {
    const router = useRouter();

    return (
        <ReviewTransaction
            {...props}
            initiallyOpen
            onClose={() => router.replace("/transactions")}
        />
    );
};
