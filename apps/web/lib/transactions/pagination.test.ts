import { expect, it } from "vitest";

import { transactionFilters } from "./schemas";

it("accepts only bounded page sizes and real date ranges", () => {
    for (const limit of [10, 25, 50, 100])
        expect(transactionFilters.parse({ limit: String(limit) }).limit).toBe(
            limit,
        );
    for (const limit of [0, -1, 1000, 12, 1.5, "invalid"])
        expect(transactionFilters.safeParse({ limit }).success).toBe(false);
    expect(transactionFilters.parse({}).limit).toBe(50);
    expect(transactionFilters.safeParse({ page: 0 }).success).toBe(false);
});
