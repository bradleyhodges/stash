/** Escape literal LIKE characters before quoting a raw PostgREST OR filter. */
export function transactionSearch(search: string) {
    const pattern = `%${search.replace(/[\\%_]/g, "\\$&")}%`;
    const quoted = `"${pattern.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;

    return {
        pattern,
        filter: `description.ilike.${quoted},merchant_name.ilike.${quoted},reference.ilike.${quoted},search_merchant.not.is.null`,
    };
}
