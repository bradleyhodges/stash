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
import type { AllocationPlan } from "@repo/shared/budget/allocation-types";
import { type JSX, useState } from "react";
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
import { PaydayAllocations } from "./allocations";
import { PaydayAmounts } from "./amounts";

const PAYDAY_CYCLES = [
    { value: DEFAULT_PAYDAY_SOURCE, label: PLAN_FREQUENCIES.fortnight },
    { value: "all:month", label: PLAN_FREQUENCIES.month },
];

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
        <Section>
            <SectionHeader className="min-h-11 gap-2 px-4 py-2 sm:px-4">
                <SectionTitle className="text-[15px]! leading-none">
                    Payday plan
                </SectionTitle>

                <PaydayHelp />
            </SectionHeader>

            <SectionContent className="space-y-3 px-0 py-4 sm:px-0 sm:py-4">
                {payday ? (
                    <>
                        <div className="grid grid-cols-2 items-start gap-2 px-4">
                            <ListSelectField
                                label="Income source"
                                showLabel={false}
                                value={
                                    combined ? DEFAULT_PAYDAY_SOURCE : source
                                }
                                onValueChange={setSelectedIncome}
                                items={incomeOptions}
                                triggerContainerClassName="h-8 pointer-coarse:h-11"
                                className="h-9! min-h-9! bg-kumo-control px-2.5 text-sm font-normal text-kumo-default pointer-coarse:h-11!"
                            />

                            {combined ? (
                                <ListSelectField
                                    label="Pay frequency"
                                    showLabel={false}
                                    value={cycle}
                                    onValueChange={setSelectedCycle}
                                    items={PAYDAY_CYCLES}
                                    triggerContainerClassName="h-8 pointer-coarse:h-11"
                                    className="h-9! min-h-9! bg-kumo-control px-2.5 text-sm font-normal text-kumo-default pointer-coarse:h-11!"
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
                                triggerContainerClassName="h-8 pointer-coarse:h-11"
                                className="h-9! min-h-9! bg-kumo-control px-2.5 text-sm font-normal text-kumo-default pointer-coarse:h-11!"
                            />
                        )}

                        <PaydayAmounts
                            payday={payday}
                            currency={plan.currency}
                            paidInto={
                                !choosePayingFrom ? receiving?.name : undefined
                            }
                        />

                        <PaydayAllocations
                            payday={payday}
                            currency={plan.currency}
                            receiving={receiving}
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
