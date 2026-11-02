"use client";

import { useRouter } from "next/navigation";

import type {
    Transaction,
    TransactionCategory,
} from "@/lib/transactions/types";

import { ReviewTransaction } from "./review-dialog";

export function TransactionRecordDialog(props: {
    transaction: Transaction;
    categories: TransactionCategory[];
}) {
    const router = useRouter();

    return (
        <ReviewTransaction
            {...props}
            initiallyOpen
            url={false}
            onClose={() => router.replace("/transactions")}
        />
    );
}
