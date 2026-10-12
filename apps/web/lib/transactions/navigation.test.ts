import { transactionHref } from "@repo/database/records/transaction-links";
import { expect, it } from "vitest";

it("encodes the full transaction identity into a relative review URL", () => {
    const href = transactionHref({
        id: "01ARZ3NDEKTSV4RRFFQ69G5FA0",
        connectionId: "01ARZ3NDEKTSV4RRFFQ69G5FA1",
        accountId: "01ARZ3NDEKTSV4RRFFQ69G5FA2",
    });
    const url = new URL(href, "https://test.invalid");
    expect(url.pathname).toBe("/transactions/txn_01ARZ3NDEKTSV4RRFFQ69G5FA0");
    expect(url.searchParams.get("connection")).toBe(
        "connection_01ARZ3NDEKTSV4RRFFQ69G5FA1",
    );
    expect(url.searchParams.get("account")).toBe(
        "account_01ARZ3NDEKTSV4RRFFQ69G5FA2",
    );
    expect(href.startsWith("/transactions/")).toBe(true);
});
