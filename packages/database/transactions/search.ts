type TransactionSearch = { pattern: string; filter: string };

/** Escapes literal LIKE characters before quoting the PostgREST OR filter. */
export const transactionSearch = (search: string): TransactionSearch => {
    const pattern = `%${search.replace(/[\\%_]/g, "\\$&")}%`;

    // Escape again for the outer PostgREST string literal
    const quoted = `"${pattern.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;

    return {
        pattern,
        filter: `description.ilike.${quoted},merchant_name.ilike.${quoted},reference.ilike.${quoted},search_merchant.not.is.null`,
    };
};
