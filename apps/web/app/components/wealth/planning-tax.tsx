"use client";
import {
    Collapsible,
    CollapsibleContent,
    CollapsibleTrigger,
} from "@repo/design-system/components/collapsible";

import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@repo/design-system/components/table";
import { useState } from "react";
import {
    estimateResidentSalary,
    type SalaryScenario,
    TAX_RULES_VERSION,
    TAX_SOURCES,
    type TaxYear,
} from "@/lib/finance/tax";
import { money } from "@/lib/wealth/format";
import { FormGrid, SelectField } from "./form";
import {
    PlanningCheck,
    PlanningError,
    PlanningNumber,
    scenarioResult,
} from "./planning-common";
import { PlanningLots } from "./planning-lots";
import { Metrics, Notice, Section } from "./workspace";

const INITIAL: SalaryScenario = {
    year: "2026-27",
    salary: 0,
    bonus: 0,
    salaryIncludesSuper: false,
    bonusIsOrdinaryEarnings: true,
    salarySacrifice: 0,
    hasHelp: false,
    repayableHelpDebt: 0,
    supportedProfileConfirmed: false,
    hospitalCoverFullYear: false,
};

export function PlanningTax() {
    const [input, setInput] = useState(INITIAL);
    const update = <K extends keyof SalaryScenario>(
        key: K,
        value: SalaryScenario[K],
    ) => setInput((current) => ({ ...current, [key]: value }));
    const { result, error } = scenarioResult(() =>
        estimateResidentSalary(input),
    );
    const estimate = result?.status === "estimated" ? result : null;
    const rows = estimate
        ? ([
              ["Cash salary and bonus", estimate.cashEarnings],
              ["Salary sacrificed to super", -estimate.salarySacrifice],
              ["Taxable income (whole dollars)", estimate.taxableIncome],
              ["Income tax before offset", estimate.incomeTaxBeforeOffset],
              ["Low income offset applied", -estimate.litoApplied],
              ["Medicare levy", estimate.medicareLevy],
              ["HELP compulsory repayment", estimate.helpRepayment],
              ["Annual cash after tax and HELP", estimate.annualTakeHome],
          ] as const)
        : [];
    return (
        <div className="space-y-8">
            <Section
                title="Salary & tax"
                help="Annual liability estimate for an adult Australian resident. The monthly figure is an annual average, not a payslip withholding amount."
            >
                <FormGrid>
                    <SelectField
                        label="Financial year"
                        value={input.year}
                        onValueChange={(value) =>
                            update("year", value as TaxYear)
                        }
                    >
                        <option value="2026-27">
                            2026–27 · current enacted rules
                        </option>
                        <option value="2025-26">2025–26</option>
                    </SelectField>
                    <PlanningNumber
                        label="Annual salary (AUD)"
                        value={input.salary}
                        onValueChange={(value) => update("salary", value)}
                        hint="Before salary sacrifice. Choose below whether employer super is included."
                    />
                    <PlanningNumber
                        label="Annual cash bonus (AUD)"
                        value={input.bonus}
                        onValueChange={(value) => update("bonus", value)}
                        hint="Bonus is outside the salary package and excludes any super paid on it."
                    />
                    <PlanningNumber
                        label="Salary sacrifice to super (AUD/year)"
                        help="Enter the annual amount of salary redirected to super before income tax. This is separate from compulsory employer super and reduces cash pay in this scenario."
                        value={input.salarySacrifice}
                        onValueChange={(value) =>
                            update("salarySacrifice", value)
                        }
                    />
                </FormGrid>
                <div className="grid gap-3 sm:grid-cols-2">
                    <PlanningCheck
                        label="Salary includes 12% employer super"
                        checked={input.salaryIncludesSuper}
                        onChange={(value) =>
                            update("salaryIncludesSuper", value)
                        }
                    />
                    <PlanningCheck
                        label="Bonus counts as ordinary earnings for super"
                        checked={input.bonusIsOrdinaryEarnings}
                        onChange={(value) =>
                            update("bonusIsOrdinaryEarnings", value)
                        }
                    />
                    <PlanningCheck
                        label="I have a HELP debt"
                        checked={input.hasHelp}
                        onChange={(value) => update("hasHelp", value)}
                    />
                </div>
                {input.hasHelp && (
                    <div className="max-w-md">
                        <PlanningNumber
                            label="Repayable HELP debt for this year (AUD)"
                            value={input.repayableHelpDebt}
                            onValueChange={(value) =>
                                update("repayableHelpDebt", value)
                            }
                            hint="After relevant indexation and repayments. Salary sacrifice is added back to HELP repayment income."
                        />
                    </div>
                )}
            </Section>
            <Section title="Check the supported assumptions">
                <Notice>
                    Single, age 18–64, resident for the entire year, salary and
                    ordinary cash bonus only. No dependants, deductions, other
                    offsets, fringe benefits, foreign or investment income,
                    Medicare exemption or special super arrangements. Salary is
                    spread evenly across the year. Employer super is shown
                    before fund tax; super tax and deductions are outside this
                    estimate.
                </Notice>
                <PlanningCheck
                    label="These assumptions describe my scenario"
                    checked={input.supportedProfileConfirmed}
                    onChange={(value) =>
                        update("supportedProfileConfirmed", value)
                    }
                />
                <PlanningCheck
                    label="I have appropriate private hospital cover for the whole year"
                    checked={input.hospitalCoverFullYear}
                    onChange={(value) => update("hospitalCoverFullYear", value)}
                />
                <p className="text-kumo-subtle text-sm leading-5">
                    Medicare levy surcharge is outside this model. Cash earnings
                    are limited to $200,000 and contributions to the standard
                    annual cap.{" "}
                    {input.year === "2026-27" &&
                        "Medicare uses the currently enacted $28,011 / $35,013 single thresholds; later legislation may revise annual thresholds."}
                </p>
                <PlanningError message={error} />
                {result?.status === "unsupported" && (
                    <div
                        role="status"
                        className="space-y-1 text-kumo-subtle text-sm"
                    >
                        {result.reasons.map((reason) => (
                            <p key={reason}>{reason}</p>
                        ))}
                    </div>
                )}
            </Section>
            {estimate && (
                <>
                    <Metrics
                        items={[
                            {
                                label: "Annual take-home",
                                value: money(estimate.annualTakeHome),
                                detail: `AUD · ${input.year}`,
                            },
                            {
                                label: "Monthly average",
                                value: money(estimate.monthlyTakeHome),
                            },
                            {
                                label: "Tax, levy & HELP",
                                value: money(estimate.totalWithheldEstimate),
                            },
                            {
                                label: "Employer super",
                                value: money(estimate.employerSuper),
                                detail: "Additional to cash earnings · before fund tax",
                            },
                        ]}
                    />
                    <Section title="Where your earnings go">
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Annual calculation</TableHead>
                                    <TableHead className="text-right">
                                        AUD
                                    </TableHead>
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
                    </Section>
                </>
            )}
            <Collapsible className="border-kumo-line border-t pt-5">
                <CollapsibleTrigger className="min-h-10 w-full cursor-pointer text-left font-medium text-sm focus-visible:outline-2 focus-visible:outline-primary">
                    Official sources & calculation version
                </CollapsibleTrigger>
                <CollapsibleContent keepMounted>
                    <div className="mt-4 space-y-3 text-kumo-subtle text-sm leading-6">
                        <p>
                            {TAX_RULES_VERSION} · rules reviewed 9 October 2026.
                            Estimates apply the resident brackets,
                            non-refundable LITO, single Medicare phase-in and
                            marginal HELP rates. No proposed tax changes are
                            assumed.
                        </p>
                        <ul className="grid gap-1 sm:grid-cols-2">
                            {TAX_SOURCES.map((source) => (
                                <li key={source.url}>
                                    <a
                                        className="text-primary underline-offset-4 hover:underline"
                                        href={source.url}
                                        target="_blank"
                                        rel="noreferrer"
                                    >
                                        {source.title}
                                    </a>
                                </li>
                            ))}
                        </ul>
                    </div>
                </CollapsibleContent>
            </Collapsible>
            <PlanningLots />
        </div>
    );
}
