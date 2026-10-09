"use client";

import { Button } from "@repo/design-system/components/kumo/components/button";
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@repo/design-system/components/table";
import { useState } from "react";
import { type LoanScenario, projectLoanPayoff } from "@/lib/finance/loan";
import { money } from "@/lib/wealth/format";
import { FormGrid, OptionalFields } from "./form";
import {
    PlanningChart,
    PlanningError,
    PlanningNumber,
    scenarioResult,
} from "./planning-common";
import { Metrics, Notice, Section } from "./workspace";

export function PlanningLoan() {
    const [input, setInput] = useState<LoanScenario>({
        principal: 0,
        annualRate: 0,
        monthlyPayment: 0,
        monthlyFee: 0,
        maxMonths: 600,
    });
    const [extra, setExtra] = useState(0);
    const [page, setPage] = useState(1);
    const update = (key: keyof LoanScenario, value: number) => {
        setInput((current) => ({ ...current, [key]: value }));
        setPage(1);
    };
    const base = scenarioResult(() => projectLoanPayoff(input));
    const { result, error } = scenarioResult(() => {
        if (!Number.isFinite(extra) || extra < 0)
            throw new RangeError(
                "Extra monthly payment must be zero or greater.",
            );
        return projectLoanPayoff({
            ...input,
            monthlyPayment: input.monthlyPayment + extra,
        });
    });
    const totalPages = Math.max(
        1,
        Math.ceil((result?.schedule.length ?? 0) / 12),
    );
    const activePage = Math.min(page, totalPages);
    return (
        <div className="space-y-8">
            <Section
                title="Loan payoff"
                help="Model a fixed rate loan with monthly repayments, and see the effect of an extra payment."
            >
                <FormGrid>
                    <PlanningNumber
                        label="Current balance (AUD)"
                        value={input.principal}
                        onValueChange={(value) => update("principal", value)}
                    />
                    <PlanningNumber
                        label="Annual interest rate (%)"
                        max="100"
                        value={input.annualRate}
                        onValueChange={(value) => update("annualRate", value)}
                    />
                    <PlanningNumber
                        label="Monthly payment (AUD)"
                        value={input.monthlyPayment}
                        onValueChange={(value) =>
                            update("monthlyPayment", value)
                        }
                        help="The total payment covers interest, fees and principal."
                    />
                    <PlanningNumber
                        label="Extra monthly payment (AUD)"
                        help="An additional amount above the regular monthly payment. Compare the payoff date and interest with the baseline to see its effect. This does not schedule a real repayment."
                        value={extra}
                        onValueChange={(value) => {
                            setExtra(value);
                            setPage(1);
                        }}
                    />
                </FormGrid>
                <OptionalFields title="Fees & calculation assumptions">
                    <FormGrid>
                        <PlanningNumber
                            label="Monthly fee (AUD)"
                            value={input.monthlyFee ?? 0}
                            onValueChange={(value) =>
                                update("monthlyFee", value)
                            }
                        />
                        <PlanningNumber
                            label="Projection limit (months)"
                            min="1"
                            max="1200"
                            step="1"
                            value={input.maxMonths ?? 600}
                            onValueChange={(value) =>
                                update("maxMonths", value)
                            }
                        />
                    </FormGrid>
                    <Notice>
                        Interest is the annual nominal rate divided by 12,
                        rounded to cents each month. Fees are charged before the
                        end-of-month payment; the last payment is reduced to the
                        amount owing. Daily interest, rate changes, offset
                        accounts, redraw and exit fees are outside this
                        scenario.
                    </Notice>
                </OptionalFields>
            </Section>
            <PlanningError message={error ?? base.error} />
            {input.principal === 0 && (
                <p className="text-muted-foreground text-sm">
                    Enter a loan balance and monthly payment to see your payoff
                    timeline.
                </p>
            )}
            {result && input.principal > 0 && (
                <>
                    {result.status === "non-amortising" && (
                        <Notice>
                            Your payment does not cover the first month’s
                            interest and fees. The balance will not reduce under
                            these assumptions.
                        </Notice>
                    )}
                    {result.status === "horizon" && (
                        <Notice>
                            The balance is not paid off within {input.maxMonths}{" "}
                            months. Remaining balance:{" "}
                            {money(result.remainingBalance)}.
                        </Notice>
                    )}
                    <Metrics
                        items={[
                            {
                                label: "Payoff",
                                value:
                                    result.months === null
                                        ? "Not reached"
                                        : `${result.months} months`,
                                detail: "Including the extra monthly payment",
                            },
                            {
                                label: "Total interest",
                                value: money(result.totalInterest),
                                detail:
                                    result.status !== "paid-off"
                                        ? "For the calculated period only"
                                        : undefined,
                            },
                            {
                                label: "Total fees",
                                value: money(result.totalFees),
                            },
                            {
                                label: "Interest saved",
                                value:
                                    result.status === "paid-off" &&
                                    base.result?.status === "paid-off"
                                        ? money(
                                              base.result.totalInterest -
                                                  result.totalInterest,
                                          )
                                        : "Not available",
                                detail: "Compared with the base payment",
                            },
                        ]}
                    />
                    {result.schedule.length > 1 && (
                        <PlanningChart
                            xLabel="Month"
                            label="Balance owing by month"
                            points={[
                                { x: 0, value: input.principal },
                                ...result.schedule.map((month) => ({
                                    x: month.month,
                                    value: month.closingBalance,
                                })),
                            ]}
                        />
                    )}
                    {result.schedule.length > 0 && (
                        <Section
                            title="Repayment schedule"
                            help={`Month ${result.schedule[(activePage - 1) * 12].month}–${result.schedule[Math.min(activePage * 12, result.schedule.length) - 1].month} of ${result.schedule.length}.`}
                        >
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>Month</TableHead>
                                        <TableHead className="text-right">
                                            Payment
                                        </TableHead>
                                        <TableHead className="text-right">
                                            Interest
                                        </TableHead>
                                        <TableHead className="text-right">
                                            Fees
                                        </TableHead>
                                        <TableHead className="text-right">
                                            Principal
                                        </TableHead>
                                        <TableHead className="text-right">
                                            Balance
                                        </TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {result.schedule
                                        .slice(
                                            (activePage - 1) * 12,
                                            activePage * 12,
                                        )
                                        .map((month) => (
                                            <TableRow key={month.month}>
                                                <TableCell>
                                                    {month.month}
                                                </TableCell>
                                                <TableCell className="text-right tabular-nums">
                                                    {money(month.payment)}
                                                </TableCell>
                                                <TableCell className="text-right tabular-nums">
                                                    {money(month.interest)}
                                                </TableCell>
                                                <TableCell className="text-right tabular-nums">
                                                    {money(month.fees)}
                                                </TableCell>
                                                <TableCell className="text-right tabular-nums">
                                                    {money(month.principal)}
                                                </TableCell>
                                                <TableCell className="text-right tabular-nums">
                                                    {money(
                                                        month.closingBalance,
                                                    )}
                                                </TableCell>
                                            </TableRow>
                                        ))}
                                </TableBody>
                            </Table>
                            {totalPages > 1 && (
                                <nav
                                    aria-label="Repayment schedule pages"
                                    className="flex items-center justify-between gap-4"
                                >
                                    <Button
                                        variant="secondary"
                                        disabled={activePage === 1}
                                        onClick={() => setPage(activePage - 1)}
                                    >
                                        Previous
                                    </Button>
                                    <span className="text-kumo-subtle text-sm">
                                        Page {activePage} of {totalPages}
                                    </span>
                                    <Button
                                        variant="secondary"
                                        disabled={activePage === totalPages}
                                        onClick={() => setPage(activePage + 1)}
                                    >
                                        Next
                                    </Button>
                                </nav>
                            )}
                        </Section>
                    )}
                </>
            )}
        </div>
    );
}
