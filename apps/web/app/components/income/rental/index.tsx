import { recordHref } from "@repo/shared/records/links";
import type { ReactElement, ReactNode } from "react";
import type { IncomeState, RentalIncome } from "@/lib/income/types";
import { dateLabel, money } from "@/lib/wealth/format";
import { EmptyState } from "../../wealth/shared/empty-state";
import {
    RecordList,
    RecordListActions,
    RecordListDetails,
    RecordListItem,
    RecordListValue,
} from "../../wealth/shared/record-list";
import { TextLink } from "../../wealth/shared/text-link";
import { RentalActions } from "./actions";
import { RentalForm } from "./form";
import {
    RentalPaymentDetails,
    RentalPaymentLoadState,
    useRentalPayments,
} from "./payment-status";

const RENT_FREQUENCIES: Record<RentalIncome["frequency"], string> = {
    week: "Weekly",
    fortnight: "Fortnightly",
    month: "Monthly",
    "two-months": "Every two months",
    quarter: "Quarterly",
    year: "Yearly",
};

/** Shows rental agreements and their matched payments for the currently loaded page. */
export const RentalSection = ({
    state,
    heading,
}: {
    state: IncomeState;
    heading: ReactNode;
}): ReactElement => {
    const payments = useRentalPayments(
        state.rentals.map((rental) => rental.id),
    );

    return (
        <section className="space-y-6">
            <header className="flex flex-wrap items-center justify-between gap-3 [&_h2]:text-lg [&_h2]:font-bold">
                {heading}

                <RentalForm state={state} />
            </header>

            {state.rentals.length > 0 && (!payments.data || payments.error) && (
                <RentalPaymentLoadState
                    error={payments.error}
                    retry={() => void payments.refetch()}
                />
            )}

            {state.rentals.length > 0 && (
                <p className="text-sm text-kumo-subtle">
                    Track matched rent below.{" "}
                    <TextLink href="/settings/notifications">
                        Choose missed rent alerts
                    </TextLink>
                    .
                </p>
            )}

            {state.rentals.length ? (
                <RecordList
                    label="Rental agreements"
                    columns="minmax(180px,1.7fr) minmax(140px,1.2fr) minmax(100px,1fr) minmax(120px,1fr) 44px"
                    headings={[
                        "Agreement",
                        "Property",
                        "Next due",
                        "Expected rent",
                    ]}
                >
                    {state.rentals.map((rental) => (
                        <RecordListItem key={rental.id}>
                            <div className="min-w-0">
                                <TextLink
                                    href={recordHref("rental", rental.id)}
                                    prefetch={false}
                                    className="wrap-break-word text-foreground"
                                >
                                    {rental.name}
                                </TextLink>

                                <p className="mt-1 text-xs text-kumo-subtle">
                                    From {dateLabel(rental.startDate)}
                                    {rental.endDate &&
                                        ` to ${dateLabel(rental.endDate)}`}
                                </p>

                                {!payments.error &&
                                    payments.data?.statuses
                                        .filter(
                                            (status) =>
                                                status.rentalId === rental.id,
                                        )
                                        .map((status) => (
                                            <RentalPaymentDetails
                                                key={status.rentalId}
                                                status={status}
                                                timezone={
                                                    payments.data.timezone
                                                }
                                            />
                                        ))}
                            </div>

                            <RecordListDetails>
                                <RecordListValue label="Property">
                                    <TextLink
                                        href={recordHref(
                                            "property",
                                            rental.propertyId,
                                        )}
                                        prefetch={false}
                                        className="font-normal wrap-break-word"
                                    >
                                        {rental.propertyName}
                                    </TextLink>
                                </RecordListValue>

                                <RecordListValue label="Next due">
                                    {dateLabel(rental.nextDue)}
                                </RecordListValue>

                                <RecordListValue label="Expected rent">
                                    <span className="font-medium">
                                        {money(rental.amount, rental.currency)}
                                    </span>

                                    <span className="mt-1 block text-xs text-kumo-subtle">
                                        {RENT_FREQUENCIES[rental.frequency]}
                                    </span>
                                </RecordListValue>
                            </RecordListDetails>

                            <RecordListActions>
                                <RentalActions rental={rental} state={state} />
                            </RecordListActions>
                        </RecordListItem>
                    ))}
                </RecordList>
            ) : (
                <EmptyState
                    title={
                        state.properties.length
                            ? "Add your first rental agreement"
                            : "Start with a rental property"
                    }
                    description={
                        state.properties.length
                            ? "Set the rent, payment cycle and receiving account for your property."
                            : "Add the property first, then connect its rental agreement and expected payments."
                    }
                    action={
                        !state.properties.length ? (
                            <TextLink href="/property">Add a property</TextLink>
                        ) : undefined
                    }
                />
            )}
        </section>
    );
};
