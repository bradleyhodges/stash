const LOOKUP_CONCURRENCY = 4;

/** Share a four-request budget across independent transaction cache lookups. */
export async function runTransactionLookups(
    lookups: readonly (() => Promise<void>)[],
) {
    for (let offset = 0; offset < lookups.length; offset += LOOKUP_CONCURRENCY)
        await Promise.all(
            lookups
                .slice(offset, offset + LOOKUP_CONCURRENCY)
                .map((lookup) => lookup()),
        );
}
