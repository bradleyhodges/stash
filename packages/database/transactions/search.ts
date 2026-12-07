type TransactionSearch = { pattern: string };

/** Escapes literal LIKE characters for substring searches in PostgreSQL. */
export const transactionSearch = (search: string): TransactionSearch => ({
    pattern: `%${search.replace(/[\\%_]/g, "\\$&")}%`,
});
