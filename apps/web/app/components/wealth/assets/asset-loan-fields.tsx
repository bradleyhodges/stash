"use client";

import type { JSX } from "react";
import { useState } from "react";
import { useWealth } from "@/lib/wealth/client";
import type { LiabilityInput } from "@/lib/wealth/types";
import { LoanFields } from "../forms/loan-fields";

/**
 * Supplies loan fields with the selected bank account and its balance source.
 *
 * @param props - The loan type used to initialize new financing.
 */
export const AssetLoanFields = ({
    type,
}: {
    type: LiabilityInput["type"];
}): JSX.Element => {
    const query = useWealth(1, "portfolio");
    const accounts = query.data?.accounts ?? [];
    const [accountId, setAccountId] = useState("");
    const [balanceSource, setBalanceSource] = useState("manual");
    const selectedAccount =
        accounts.find((account) => account.id === accountId) ?? null;

    return (
        <>
            <input type="hidden" name="balanceSource" value={balanceSource} />

            <LoanFields
                type={type}
                name={selectedAccount?.name}
                accounts={accounts}
                accountId={accountId}
                setAccountId={setAccountId}
                setBalanceSource={setBalanceSource}
                selectedAccount={selectedAccount}
                linkedAccountId={accountId || null}
                bankTerms={selectedAccount?.loanTerms ?? null}
                bankBalance={selectedAccount?.balance}
                bankTracking={balanceSource === "bank"}
                reset={() => {
                    setAccountId("");
                    setBalanceSource("manual");
                }}
            />
        </>
    );
};
