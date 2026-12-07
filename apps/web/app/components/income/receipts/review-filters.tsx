import { Button } from "@repo/design-system/components/kumo/components/button";
import type { ReactElement } from "react";
import type { ReceiptReview } from "@/lib/income/receipt-view";
import { Field } from "../../wealth/forms/field";
import { SelectField } from "../../wealth/forms/select-field";

interface ReviewFiltersProps {
    search: string;
    review: ReceiptReview;
    total: number;
    visible: number;
    setSearch: (value: string) => void;
    setReview: (value: ReceiptReview) => void;
    resetReview: () => void;
}

/** Filters the loaded receipt page without changing the selected date range. */
export const ReviewFilters = ({
    search,
    review,
    total,
    visible,
    setSearch,
    setReview,
    resetReview,
}: ReviewFiltersProps): ReactElement => {
    return (
        <>
            <div className="grid items-end gap-3 border-t border-kumo-line pt-4 sm:grid-cols-[minmax(180px,1fr)_220px]">
                <Field
                    label="Search this page"
                    type="search"
                    placeholder="Description, account, source or customer…"
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                />

                <SelectField
                    label="Attribution on this page"
                    value={review === "all" ? null : review}
                    onValueChange={(value) =>
                        setReview((value || "all") as ReceiptReview)
                    }
                >
                    <option value="">All receipts</option>

                    <option value="review">Unassigned or needs review</option>

                    <option value="matched">Matched to income</option>
                </SelectField>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-kumo-subtle">
                <span role="status">
                    {visible} of {total} receipts on this page · Expand a
                    receipt to review it
                </span>

                {(search || review !== "all") && (
                    <Button variant="ghost" onClick={resetReview}>
                        Clear review filters
                    </Button>
                )}
            </div>
        </>
    );
};
