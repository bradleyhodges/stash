"use client";
import { useLiabilities } from "./liabilities-provider";
import { LoanDialog } from "./loan-dialog";
export function AddLiability() {
    const { query } = useLiabilities();
    return query.data ? <LoanDialog accounts={query.data.accounts} /> : null;
}
