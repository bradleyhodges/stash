import { transactionHref } from "@repo/database/records/transaction-links";
import { expect, it } from "vitest";

it("encodes the full transaction identity into a relative review URL", () => {
    const href = transactionHref({
        id: "charge/with space",
        connectionId: "connection+one",
        accountId: "account&two",
    });
    const url = new URL(href, "https://test.invalid");
    expect(url.pathname).toBe("/transactions/charge%2Fwith%20space");
    expect(url.searchParams.get("connection")).toBe("connection+one");
    expect(url.searchParams.get("account")).toBe("account&two");
    expect(href.startsWith("/transactions/")).toBe(true);
});
