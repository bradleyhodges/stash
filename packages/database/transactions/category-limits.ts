/** Bound complete catalogue reads without silently truncating provider categories. */
export const MAX_TRANSACTION_CATEGORY_ROWS = 10_000;
export const MAX_BUDGET_ITEM_ORDER = 1_000;
/** Include the live catalogue and one preserved legacy group per displayed item. */
export const MAX_BUDGET_CATEGORY_ORDER =
    MAX_TRANSACTION_CATEGORY_ROWS + MAX_BUDGET_ITEM_ORDER;
