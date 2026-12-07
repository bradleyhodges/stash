import Link from "next/link";
import type { JSX } from "react";
import { money, percent } from "@/lib/wealth/format";
import type { DebtSummary, OweKey } from "@/lib/wealth/overview";
import { EmptyState } from "../shared/empty-state";
import { InfoPopover } from "../shared/info-popover";
import {
    Section,
    SectionContent,
    SectionDescription,
    SectionHeader,
    SectionTitle,
} from "../shared/section";
import { TextLink } from "../shared/text-link";
import styles from "../shared/visuals.module.css";

/** The number of debts shown before deferring to the liabilities page. */
const VISIBLE_DEBTS = 5;

const DEBT_TYPE: Record<OweKey, string> = {
    mortgage: "Home loan",
    vehicle: "Vehicle loan",
    personal: "Personal loan",
    credit: "Credit card",
    other: "Other debt",
};

/**
 * Outstanding debts ordered from the highest interest rate down.
 *
 * Ordering by rate puts the most expensive borrowing first, which is where an
 * extra repayment reduces interest the most.
 *
 * @param props.debts - The ranked debts and their totals.
 * @param props.currency - The reporting currency.
 */
export const DebtsPanel = ({
    debts,
    currency,
}: {
    debts: DebtSummary;
    currency: string;
}): JSX.Element => {
    const amount = (value: number) => money(value, currency, true);
    const visible = debts.rows.slice(0, VISIBLE_DEBTS);

    return (
        <Section className="h-full *:data-[slot=frame]:h-full">
            <SectionHeader>
                <div>
                    <div className="flex items-center gap-0.5">
                        <SectionTitle>Debts</SectionTitle>

                        <InfoPopover title="Debts">
                            Loans and cards with an outstanding {currency}{" "}
                            balance, ordered by interest rate. The yearly
                            interest is a simple estimate from current balances
                            and rates; actual interest depends on repayments,
                            fees and how each lender compounds.
                        </InfoPopover>
                    </div>

                    <SectionDescription>
                        Highest interest rate first
                    </SectionDescription>
                </div>

                <TextLink href="/liabilities">All debts</TextLink>
            </SectionHeader>

            <SectionContent className="flex-1">
                {debts.rows.length === 0 ? (
                    <EmptyState
                        className="rounded-lg"
                        title="No debts recorded"
                        description="Home loans, car loans and cards you add, or connect through your bank, appear here with their rates."
                        action={
                            <TextLink href="/liabilities/new">
                                Add a debt
                            </TextLink>
                        }
                    />
                ) : (
                    <>
                        <dl className="grid grid-cols-3 gap-4 border-b border-kumo-line pb-4">
                            <div>
                                <dt className="text-sm text-kumo-subtle">
                                    Owed
                                </dt>

                                <dd className="mt-0.5 text-lg font-semibold">
                                    {amount(debts.total)}
                                </dd>
                            </div>

                            <div>
                                <dt className="text-sm text-kumo-subtle">
                                    Average rate
                                </dt>

                                <dd className="mt-0.5 text-lg font-semibold">
                                    {debts.weightedRate === null
                                        ? "Not available"
                                        : percent(debts.weightedRate, 2)}
                                </dd>
                            </div>

                            <div>
                                <dt className="text-sm text-kumo-subtle">
                                    Interest a year
                                </dt>

                                <dd className="mt-0.5 text-lg font-semibold">
                                    ~{amount(debts.annualInterest)}
                                </dd>
                            </div>
                        </dl>

                        <ul className="-mx-2">
                            {visible.map((row) => (
                                <li key={row.id}>
                                    <Link
                                        href={
                                            row.href ?? `/liabilities/${row.id}`
                                        }
                                        className={`${styles.rowLink} grid min-h-12 grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-4 rounded-lg px-2 py-2 focus-visible:outline-2 focus-visible:outline-primary`}
                                    >
                                        <span className="min-w-0">
                                            <span className="block truncate text-sm font-medium">
                                                {row.name}
                                            </span>

                                            {row.name.toLocaleLowerCase(
                                                "en-AU",
                                            ) !==
                                                DEBT_TYPE[
                                                    row.type
                                                ].toLocaleLowerCase(
                                                    "en-AU",
                                                ) && (
                                                <span className="block text-xs text-kumo-subtle">
                                                    {DEBT_TYPE[row.type]}
                                                </span>
                                            )}
                                        </span>

                                        <span className="text-right text-sm text-kumo-subtle tabular-nums">
                                            {percent(row.rate, 2)}
                                        </span>

                                        <span className="w-24 text-right text-sm font-medium tabular-nums">
                                            {amount(row.balance)}
                                        </span>
                                    </Link>
                                </li>
                            ))}
                        </ul>

                        {debts.rows.length > VISIBLE_DEBTS && (
                            <TextLink href="/liabilities">
                                {debts.rows.length - VISIBLE_DEBTS} more debts
                            </TextLink>
                        )}
                    </>
                )}
            </SectionContent>
        </Section>
    );
};
