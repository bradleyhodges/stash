"use client";

import { paydayPlan } from "@repo/database/budget/allocations";
import {
    combinedPaydayFrequency,
    DEFAULT_PAYDAY_SOURCE,
    paydayReceivingAccounts,
    paydaySourceOptions,
    resolvePaydaySource,
} from "@repo/database/budget/payday-options";
import { PLAN_FREQUENCIES } from "@repo/database/budget/schedule";
import { cn } from "@repo/design-system/lib/utils";
import type {
    AllocationPlan,
    PaydayPlan,
    PlanAccount,
} from "@repo/shared/budget/allocation-types";
import { type JSX, useState } from "react";
import { money } from "@/lib/wealth/format";
import { ListSelectField } from "../../../forms/select-field";
import { AccountLabel } from "../../../shared/account-label";
import {
    HelpCallout,
    HelpCalloutClose,
    HelpCalloutContent,
    HelpCalloutDescription,
    HelpCalloutHeader,
    HelpCalloutTitle,
    HelpCalloutTrigger,
} from "../../../shared/help-callout";
import {
    Section,
    SectionContent,
    SectionHeader,
    SectionTitle,
} from "../../../shared/section";
import { TextLink } from "../../../shared/text-link";
import { PaydayDestination } from "./destination";

const PAYDAY_CYCLES = [
    { value: DEFAULT_PAYDAY_SOURCE, label: PLAN_FREQUENCIES.fortnight },
    { value: "all:month", label: PLAN_FREQUENCIES.month },
];
const SELECT_HEIGHT = "h-8 pointer-coarse:h-11";
const SELECT_TRIGGER =
    "bg-kumo-control px-2.5 text-sm font-normal text-kumo-default";

/** Previews how much to set aside from the selected income and payment cycle. */
export const BudgetPayday = ({
    plan,
}: {
    plan: AllocationPlan;
}): JSX.Element => {
    const [selectedIncome, setSelectedIncome] = useState<string | null>(null);
    const [selectedCycle, setSelectedCycle] = useState<string | null>(null);
    const [payingFrom, setPayingFrom] = useState<string | null>(null);

    // Preserve the saved default and keep the combined cycle while viewing an individual source
    const savedSource = plan.editor?.paydaySource;
    const source = resolvePaydaySource(plan, selectedIncome ?? savedSource);
    const combined = combinedPaydayFrequency(source) !== null;
    const cycle =
        selectedCycle ??
        PAYDAY_CYCLES.find(({ value }) => value === savedSource)?.value ??
        DEFAULT_PAYDAY_SOURCE;
    const payday = paydayPlan(plan, combined ? cycle : source, payingFrom);
    const incomeOptions = [
        { value: DEFAULT_PAYDAY_SOURCE, label: "All income" },
        ...paydaySourceOptions(plan).filter(
            ({ value }) => !combinedPaydayFrequency(value),
        ),
    ];

    // Only a combined plan with several eligible accounts needs a paying-account selector
    const receivingAccounts = paydayReceivingAccounts(plan);
    const choosePayingFrom = combined && receivingAccounts.length > 1;
    const receiving = plan.accounts.find(
        (account) =>
            account.id === payday?.income.accountId &&
            account.currency === plan.currency,
    );

    return (
        <Section className="my-0">
            <SectionHeader className="min-h-11 gap-2 px-4 py-2 sm:px-4">
                <SectionTitle>Payday plan</SectionTitle>

                <PaydayHelp />
            </SectionHeader>

            <SectionContent className="space-y-3 p-4 sm:p-4">
                {payday ? (
                    <>
                        <div className="grid grid-cols-2 items-start gap-2">
                            <ListSelectField
                                label="Income source"
                                showLabel={false}
                                value={
                                    combined ? DEFAULT_PAYDAY_SOURCE : source
                                }
                                onValueChange={setSelectedIncome}
                                items={incomeOptions}
                                triggerContainerClassName={SELECT_HEIGHT}
                                className={SELECT_TRIGGER}
                            />

                            {combined ? (
                                <ListSelectField
                                    label="Pay frequency"
                                    showLabel={false}
                                    value={cycle}
                                    onValueChange={setSelectedCycle}
                                    items={PAYDAY_CYCLES}
                                    triggerContainerClassName={SELECT_HEIGHT}
                                    className={SELECT_TRIGGER}
                                />
                            ) : (
                                <p className="flex min-h-8 items-center rounded-md border border-kumo-line bg-kumo-tint px-2.5 text-sm pointer-coarse:min-h-11">
                                    <span className="sr-only">
                                        Pay frequency:{" "}
                                    </span>
                                    {PLAN_FREQUENCIES[payday.income.frequency]}
                                </p>
                            )}
                        </div>

                        {choosePayingFrom && (
                            <ListSelectField
                                label="Paying from"
                                value={receiving?.id ?? null}
                                onValueChange={setPayingFrom}
                                items={receivingAccounts.map((account) => ({
                                    value: account.id,
                                    label: account.name,
                                    content: (
                                        <AccountLabel
                                            name={account.name}
                                            logo={account.institutionLogo}
                                        />
                                    ),
                                }))}
                                triggerContainerClassName={SELECT_HEIGHT}
                                className={SELECT_TRIGGER}
                            />
                        )}

                        <PaydayAllocations
                            payday={payday}
                            currency={plan.currency}
                            receiving={receiving}
                            showReceiving={!choosePayingFrom}
                        />
                    </>
                ) : (
                    <p className="text-sm leading-5 text-kumo-subtle">
                        Add take-home pay or rental income to build your
                        transfer plan.{" "}
                        <TextLink href="/income">Configure income</TextLink>.
                    </p>
                )}
            </SectionContent>
        </Section>
    );
};

/** Presents the per-cycle summary, remaining setup and destination totals. */
const PaydayAllocations = ({
    payday,
    currency,
    receiving,
    showReceiving,
}: {
    payday: PaydayPlan;
    currency: string;
    receiving?: PlanAccount;
    showReceiving: boolean;
}): JSX.Element => (
    <>
        <PaydayAmounts
            payday={payday}
            currency={currency}
            paidInto={showReceiving ? receiving?.name : undefined}
        />

        {!receiving && (
            <TextLink href={payday.income.href} className="block">
                Set the receiving account
            </TextLink>
        )}

        {payday.issues.length > 0 && (
            <ul className="space-y-1 rounded-md bg-amber-50 p-2.5 text-xs leading-5 text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                {payday.issues.map((issue) => (
                    <li key={issue}>{issue}</li>
                ))}
            </ul>
        )}

        {payday.destinations.length > 0 && (
            <ul className="divide-y divide-kumo-hairline">
                {payday.destinations.map((destination) => (
                    <PaydayDestination
                        key={destination.accountId ?? "unassigned"}
                        destination={destination}
                        currency={currency}
                        receivingId={receiving?.id}
                    />
                ))}
            </ul>
        )}

        <dl className="flex items-baseline justify-between gap-2 border-t border-kumo-line pt-3 text-sm">
            <dt>Total to set aside</dt>

            <dd className="font-medium tabular-nums">
                {money(payday.required, currency)}
            </dd>
        </dl>
    </>
);

/** Pairs the payment and remaining funds while keeping a shortfall or missing amount visible. */
const PaydayAmounts = ({
    payday,
    currency,
    paidInto,
}: {
    payday: PaydayPlan;
    currency: string;
    paidInto?: string;
}): JSX.Element => {
    const remaining = payday.unallocated;
    const shortfall = remaining !== null && remaining < 0;

    return (
        <dl className="grid grid-cols-2 divide-x divide-kumo-line py-0.5">
            <div className="min-w-0 space-y-0.5 pr-3">
                <dt className="text-xs leading-4 wrap-anywhere text-kumo-subtle">
                    {paidInto ? `Paid into ${paidInto}` : "Income per cycle"}
                </dt>

                <dd className="text-lg font-semibold tabular-nums">
                    {money(payday.income.amount, currency)}
                </dd>
            </div>

            <div className="min-w-0 space-y-0.5 pl-3 text-right">
                <dt className="text-xs leading-4 text-kumo-subtle">
                    {shortfall ? "Shortfall" : "Left to allocate"}
                </dt>

                <dd
                    className={cn(
                        "text-lg font-semibold tabular-nums",
                        remaining !== null &&
                            (shortfall
                                ? "text-red-700 dark:text-red-300"
                                : "text-emerald-700 dark:text-emerald-300"),
                    )}
                >
                    {remaining === null
                        ? "Needs review"
                        : money(Math.abs(remaining), currency)}
                </dd>
            </div>
        </dl>
    );
};

/** Keeps the calculation and scheduling guidance available alongside the plan. */
const PaydayHelp = (): JSX.Element => (
    <HelpCallout>
        <HelpCalloutTrigger aria-label="About Payday plan" />

        <HelpCalloutContent align="end">
            <HelpCalloutHeader>
                <HelpCalloutTitle>Payday plan</HelpCalloutTitle>

                <HelpCalloutClose />
            </HelpCalloutHeader>

            <HelpCalloutDescription>
                Monthly costs are converted to the selected pay cycle. Shared
                expenses are split by income, and savings use what each source
                has left after commitments. Totals are rounded together to the
                cent.
            </HelpCalloutDescription>

            <p className="text-sm leading-5 text-kumo-subtle">
                Suggested transfers only. Check your balances and{" "}
                <TextLink href="/bills">bills calendar</TextLink> before
                scheduling transfers.
            </p>
        </HelpCalloutContent>
    </HelpCallout>
);
