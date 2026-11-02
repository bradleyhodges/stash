import type { WealthSnapshotDetails } from "@repo/database/wealth/snapshot-details";
import type { ReactNode } from "react";

import { dateLabel, money, percent } from "@/lib/wealth/format";

function BreakdownGroup({
    title,
    count,
    children,
}: {
    title: string;
    count: number;
    children: ReactNode;
}) {
    return (
        <section className="space-y-3 border-t border-kumo-line pt-4">
            <h3 className="text-sm font-semibold">{title}</h3>
            {count ? (
                <ul className="divide-y divide-kumo-line">{children}</ul>
            ) : (
                <p className="text-xs text-kumo-subtle">
                    None recorded in this snapshot.
                </p>
            )}
        </section>
    );
}

function BreakdownRecord({
    name,
    description,
    children,
}: {
    name: string;
    description?: ReactNode;
    children: ReactNode;
}) {
    return (
        <li className="grid gap-3 py-3 first:pt-0 last:pb-0 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:gap-6">
            <div className="min-w-0">
                <p className="text-sm font-medium wrap-anywhere">{name}</p>
                {description && (
                    <p className="mt-1 text-xs leading-5 wrap-anywhere text-kumo-subtle">
                        {description}
                    </p>
                )}
            </div>
            <dl className="grid min-w-0 grid-cols-2 gap-x-4 gap-y-3 text-xs sm:grid-cols-3">
                {children}
            </dl>
        </li>
    );
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
    return (
        <div className="min-w-0">
            <dt className="text-kumo-subtle">{label}</dt>
            <dd className="mt-1 wrap-anywhere tabular-nums">{children}</dd>
        </div>
    );
}

const frequencyLabels = {
    week: "weekly",
    fortnight: "fortnightly",
    month: "monthly",
    "two-months": "every two months",
    quarter: "quarterly",
    year: "yearly",
} as const;

function recordType(value: string) {
    return value.replaceAll("_", " ").replaceAll("-", " ").toLowerCase();
}

/** Show the saved fields directly so later edits cannot alter a historical breakdown. */
export function SnapshotBreakdown({
    details,
    currency,
    capturedAt,
}: {
    details: WealthSnapshotDetails;
    currency: string;
    capturedAt?: string;
}) {
    return (
        <div className="space-y-5">
            <p className="text-xs leading-5 text-kumo-subtle">
                {capturedAt && `Captured ${dateLabel(capturedAt)}. `}
                These are the values known when this snapshot was saved. Dates
                below show when each balance or value was last updated. Records
                keep their original currency; totals include {currency} only.
            </p>
            <BreakdownGroup title="Assets" count={details.assets.length}>
                {details.assets.map((asset) => (
                    <BreakdownRecord
                        key={asset.id}
                        name={asset.name}
                        description={[
                            asset.kind === "other"
                                ? "Other asset"
                                : asset.kind === "property"
                                  ? "Property"
                                  : "Vehicle",
                            asset.isPrimaryResidence
                                ? "Primary residence"
                                : null,
                            asset.otherType && asset.otherType !== "other"
                                ? recordType(asset.otherType)
                                : null,
                        ]
                            .filter(Boolean)
                            .join(" · ")}
                    >
                        <Detail label="Current value">
                            {money(asset.currentValue, asset.currency)}
                        </Detail>
                        <Detail label="Purchase value">
                            {money(asset.purchaseValue, asset.currency)}
                        </Detail>
                        <Detail label="Valued on">
                            {dateLabel(asset.valuationDate)}
                        </Detail>
                        {asset.quantityGrams !== null && (
                            <Detail label="Weight">
                                {asset.quantityGrams.toLocaleString("en-AU", {
                                    maximumFractionDigits: 4,
                                })}{" "}
                                g
                            </Detail>
                        )}
                    </BreakdownRecord>
                ))}
            </BreakdownGroup>
            <BreakdownGroup
                title="Bank accounts"
                count={details.accounts.length}
            >
                {details.accounts.map((account) => (
                    <BreakdownRecord
                        key={account.id}
                        name={account.name}
                        description={recordType(account.type)}
                    >
                        <Detail label="Balance">
                            {money(account.balance, account.currency)}
                        </Detail>
                        <Detail label="Balance updated">
                            {dateLabel(account.observedAt)}
                        </Detail>
                        {!account.includedInTotals && (
                            <Detail label="In totals">
                                {account.currency !== currency
                                    ? `Excluded (${account.currency})`
                                    : details.liabilities.some(
                                            (loan) =>
                                                loan.linkedAccountId ===
                                                account.id,
                                        )
                                      ? "Through linked liability"
                                      : "Not included"}
                            </Detail>
                        )}
                    </BreakdownRecord>
                ))}
            </BreakdownGroup>
            <BreakdownGroup title="Investments" count={details.holdings.length}>
                {details.holdings.map((holding) => (
                    <BreakdownRecord
                        key={holding.id}
                        name={holding.name}
                        description={holding.symbol}
                    >
                        <Detail label="Value">
                            {money(holding.currentValue, holding.currency)}
                        </Detail>
                        <Detail label="Units">
                            {holding.units.toLocaleString("en-AU", {
                                maximumFractionDigits: 8,
                            })}
                        </Detail>
                        <Detail label="Unit price">
                            {money(holding.currentPrice, holding.currency)}
                        </Detail>
                        <Detail label="Price updated">
                            {dateLabel(holding.priceDate)}
                        </Detail>
                    </BreakdownRecord>
                ))}
            </BreakdownGroup>
            <BreakdownGroup
                title="Superannuation"
                count={details.superAccounts.length}
            >
                {details.superAccounts.map((account) => (
                    <BreakdownRecord key={account.id} name={account.name}>
                        <Detail label="Balance">
                            {money(account.balance, account.currency)}
                        </Detail>
                        <Detail label="Balance updated">
                            {dateLabel(account.balanceDate)}
                        </Detail>
                    </BreakdownRecord>
                ))}
            </BreakdownGroup>
            <BreakdownGroup
                title="Liabilities"
                count={details.liabilities.length}
            >
                {details.liabilities.map((loan) => (
                    <BreakdownRecord
                        key={loan.id}
                        name={loan.name}
                        description={[
                            recordType(loan.type),
                            loan.rateType
                                ? `${recordType(loan.rateType)} rate`
                                : null,
                            loan.repaymentType
                                ? recordType(loan.repaymentType)
                                : null,
                        ]
                            .filter(Boolean)
                            .join(" · ")}
                    >
                        <Detail label="Balance owing">
                            {money(loan.balance, loan.currency)}
                        </Detail>
                        {loan.creditMinimumPercentage != null && (
                            <>
                                <Detail label="Monthly minimum">
                                    {loan.creditMinimumPercentage}%
                                </Detail>
                                <Detail label="Baseline floor">
                                    {loan.creditMinimumFloor == null
                                        ? "None"
                                        : money(
                                              loan.creditMinimumFloor,
                                              loan.currency,
                                          )}
                                </Detail>
                            </>
                        )}
                        <Detail label="Interest rate">
                            {loan.interestRate === null
                                ? "Not recorded"
                                : percent(loan.interestRate, 3)}
                        </Detail>
                        <Detail label="Repayment">
                            {money(loan.repaymentAmount, loan.currency)}
                            {loan.repaymentAmount !== null &&
                                loan.repaymentFrequency &&
                                ` ${frequencyLabels[loan.repaymentFrequency]}`}
                        </Detail>
                        <Detail label="Original balance">
                            {money(loan.startBalance, loan.currency)}
                        </Detail>
                        <Detail label="Start date">
                            {dateLabel(loan.startDate)}
                        </Detail>
                        <Detail label="End date">
                            {dateLabel(loan.endDate)}
                        </Detail>
                        <Detail label="Next repayment">
                            {dateLabel(loan.nextPaymentDate)}
                        </Detail>
                        <Detail label="Balance source">
                            {loan.balanceSource === "bank"
                                ? "Linked bank account"
                                : "Manual balance"}
                        </Detail>
                        {loan.balanceSource === "bank" && (
                            <Detail label="Balance updated">
                                {dateLabel(loan.observedAt)}
                            </Detail>
                        )}
                    </BreakdownRecord>
                ))}
            </BreakdownGroup>
        </div>
    );
}
