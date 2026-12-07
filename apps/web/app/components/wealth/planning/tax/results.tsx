import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@repo/design-system/components/table";
import type { JSX, ReactNode } from "react";
import { money } from "@/lib/wealth/format";
import { Metrics } from "../../shared/metrics";
import { Section, SectionContent, SectionHeader } from "../../shared/section";
import { TaxDetails } from "./fields";
import { TaxReportActions } from "./report-actions";
import type { TaxScenarioState } from "./use-scenario";

/**
 * Presents the tax estimate at the annual and pay-period scales and shows super separately
 * from take-home pay.
 *
 * @param props - The active tax scenario and optional heading.
 */
export const TaxResults = ({
    state,
    heading,
}: {
    state: TaxScenarioState;
    heading: ReactNode;
}): JSX.Element | null => {
    const { input, estimate, rows } = state;
    if (!estimate) return null;
    const periods = [input.weeksPerYear, input.weeksPerYear / 2, 12, 1];
    const summary: readonly (readonly [string, number])[] = [
        ["Cash income", estimate.cashIncome],
        ["Tax, Medicare & study loan", estimate.annualTaxLiability],
        ["Cash after tax & contributions", estimate.annualTakeHome],
        ["Super after fund tax", estimate.netSuper],
    ];
    const superRows: readonly (readonly [string, number])[] = [
        ["Employer super", estimate.employerSuper],
        ["Salary sacrificed to super", estimate.salarySacrifice],
        ["Deductible personal contributions", input.personalDeductibleSuper],
        ["After-tax personal contributions", input.afterTaxSuper],
        ["Contributions tax", -estimate.superContributionsTax],
        ["Division 293 tax", -estimate.division293],
        ["Low income super tax offset", estimate.listo],
        ["Government co-contribution", estimate.coContribution],
        ["Net addition to your super", estimate.netSuper],
        ["Remaining concessional cap", estimate.remainingConcessionalCap],
    ];

    return (
        <>
            <Metrics
                items={[
                    {
                        label: "Annual cash after tax",
                        value: money(estimate.annualTakeHome),
                        detail: `AUD · ${input.year} · after entered super and packaging`,
                    },
                    {
                        label: "Fortnightly average",
                        value: money(estimate.fortnightlyTakeHome),
                    },
                    {
                        label: "Tax, Medicare & study loan",
                        value: money(estimate.annualTaxLiability),
                        detail: `${estimate.effectiveTaxRate}% effective tax rate, excluding study loan`,
                    },
                    {
                        label: "Net super contributions",
                        value: money(estimate.netSuper),
                        detail: "After contributions tax and Division 293",
                    },
                ]}
            />

            <Section>
                <SectionHeader>{heading}</SectionHeader>

                <SectionContent>
                    <TaxReportActions
                        input={input}
                        estimate={estimate}
                        family={
                            state.family.enabled
                                ? {
                                      input: state.family.input,
                                      estimate: state.family.estimate,
                                  }
                                : undefined
                        }
                    />

                    <p className="text-sm leading-5 text-kumo-subtle">
                        Weekly, fortnightly and monthly amounts are averages of
                        the annual estimate. Your payslip can differ because
                        payroll withholding uses separate ATO tables and
                        rounding.
                    </p>

                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead>Summary (AUD)</TableHead>

                                {[
                                    "Weekly",
                                    "Fortnightly",
                                    "Monthly",
                                    "Annually",
                                ].map((period) => (
                                    <TableHead
                                        key={period}
                                        className="text-right"
                                    >
                                        {period}
                                    </TableHead>
                                ))}
                            </TableRow>
                        </TableHeader>

                        <TableBody>
                            {summary.map(([label, amount]) => (
                                <TableRow key={label}>
                                    <TableCell className="whitespace-nowrap">
                                        {label}
                                    </TableCell>

                                    {periods.map((divisor, index) => (
                                        <TableCell
                                            key={
                                                [
                                                    "week",
                                                    "fortnight",
                                                    "month",
                                                    "year",
                                                ][index]
                                            }
                                            className="text-right tabular-nums"
                                        >
                                            {money(amount / divisor)}
                                        </TableCell>
                                    ))}
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>

                    <TaxDetails title="Annual tax calculation">
                        <p className="text-sm leading-5 text-kumo-subtle">
                            Tax deductions reduce taxable income and are not
                            subtracted again from the cash total. Net capital
                            gains and franking credits are included for tax
                            only.
                        </p>

                        <AnnualTable
                            rows={rows.filter(([, amount]) => amount !== 0)}
                        />

                        <p className="text-sm leading-5 text-kumo-subtle">
                            HELP repayment income:{" "}
                            {money(estimate.repaymentIncome)}. Income for
                            Medicare surcharge:{" "}
                            {money(estimate.surchargeIncome)}. Surcharge rate:{" "}
                            {(estimate.medicareSurchargeRate * 100).toFixed(2)}
                            %.
                        </p>
                    </TaxDetails>

                    <TaxDetails title="Annual super calculation">
                        <AnnualTable rows={superRows} />

                        <p className="text-sm leading-5 text-kumo-subtle">
                            Concessional cap including entered carry-forward
                            capacity: {money(estimate.concessionalCap)}.
                            Contributions to your spouse's fund are excluded
                            from your super total.
                        </p>
                    </TaxDetails>

                    {(input.annualTaxPaid > 0 ||
                        estimate.estimatedRefund > 0) && (
                        <p className="text-sm leading-6">
                            <strong>
                                {estimate.estimatedRefund >= 0
                                    ? "Estimated refund"
                                    : "Estimated additional tax"}
                                : {money(Math.abs(estimate.estimatedRefund))}
                            </strong>{" "}
                            · Based on {money(input.annualTaxPaid)} of entered
                            tax payments for the whole year. Division 293 is
                            shown separately in super.
                        </p>
                    )}
                </SectionContent>
            </Section>
        </>
    );
};

const AnnualTable = ({
    rows,
}: {
    rows: readonly (readonly [string, number])[];
}) => (
    <Table>
        <TableHeader>
            <TableRow>
                <TableHead>Annual calculation</TableHead>

                <TableHead className="text-right">AUD</TableHead>
            </TableRow>
        </TableHeader>

        <TableBody>
            {rows.map(([label, amount]) => (
                <TableRow key={label}>
                    <TableCell>{label}</TableCell>

                    <TableCell className="text-right tabular-nums">
                        {money(amount)}
                    </TableCell>
                </TableRow>
            ))}
        </TableBody>
    </Table>
);
