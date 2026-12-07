import type { JSX } from "react";
import { FAMILY_BENEFITS_SOURCES } from "@/lib/finance/family-benefits";
import { money } from "@/lib/wealth/format";
import { FormGrid } from "../../forms/form-layout";
import { Notice } from "../../shared/notice";
import {
    Section,
    SectionContent,
    SectionHeader,
    SectionTitle,
} from "../../shared/section";
import { PlanningCheck } from "../fields/check";
import { PlanningNumber } from "../fields/number";
import { FamilyChildren, FamilyMaintenance } from "./family-children";
import { TaxDetails } from "./fields";
import type { FamilyBenefitsState } from "./use-family-benefits";

export const TaxFamilyBenefits = ({
    state,
}: {
    state: FamilyBenefitsState;
}): JSX.Element => {
    const { household, update, estimate } = state;

    return (
        <Section>
            <SectionHeader>
                <SectionTitle>Family Tax Benefit</SectionTitle>
            </SectionHeader>

            <SectionContent>
                <PlanningCheck
                    label="Include a Family Tax Benefit estimate"
                    checked={state.enabled}
                    onChange={state.setEnabled}
                />

                {state.enabled && (
                    <>
                        <p className="text-sm text-kumo-subtle">
                            Uses your salary and tax scenario above for{" "}
                            {state.input.year}. Relationship status follows the
                            Medicare household setting. Child eligibility and
                            partner income use separate Family Tax Benefit
                            rules.
                        </p>

                        <PlanningCheck
                            label="Our family meets residence, waiting-period, care and child health requirements"
                            checked={household.residencyEligible}
                            onChange={(value) =>
                                update("residencyEligible", value)
                            }
                        />

                        <FormGrid>
                            {state.input.partnered && (
                                <PlanningNumber
                                    label="Partner final FTB adjusted taxable income (AUD/year)"
                                    required
                                    value={
                                        household.spouseAdjustedTaxableIncome
                                    }
                                    onValueChange={(value) =>
                                        update(
                                            "spouseAdjustedTaxableIncome",
                                            value,
                                        )
                                    }
                                    help="Include all required adjustments and deduct their child support paid. This is different from Medicare surcharge income."
                                />
                            )}

                            <PlanningNumber
                                label="Additional foreign income for FTB (AUD/year)"
                                required
                                value={household.foreignIncomeAdjustment}
                                onValueChange={(value) =>
                                    update("foreignIncomeAdjustment", value)
                                }
                                help="Only income not already included in your tax scenario or its exempt foreign employment field."
                            />

                            <PlanningNumber
                                label="Tax-free pensions and benefits for FTB (AUD/year)"
                                required
                                value={household.taxFreeBenefits}
                                onValueChange={(value) =>
                                    update("taxFreeBenefits", value)
                                }
                            />

                            <PlanningNumber
                                label="Child support I paid (AUD/year)"
                                required
                                value={household.childSupportPaid}
                                onValueChange={(value) =>
                                    update("childSupportPaid", value)
                                }
                            />
                        </FormGrid>

                        <FamilyChildren state={state} />

                        <TaxDetails title="Child support received">
                            <FamilyMaintenance state={state} />
                        </TaxDetails>

                        <TaxDetails title="Supplements and special eligibility">
                            <PlanningCheck
                                label="Income confirmation, tax lodgement and reconciliation requirements for supplements are met"
                                checked={household.supplementsEligible}
                                onChange={(value) =>
                                    update("supplementsEligible", value)
                                }
                            />

                            <PlanningNumber
                                label="Days either partner receives parental leave pay"
                                required
                                step="1"
                                max="365"
                                value={household.paidParentalLeaveDays ?? 0}
                                onValueChange={(value) =>
                                    update("paidParentalLeaveDays", value)
                                }
                                help="Count each day once, including overlapping payments. Part B excludes these days."
                            />

                            {(
                                [
                                    [
                                        "grandparentCarer",
                                        "I meet the grandparent-carer exception for Part B",
                                    ],
                                    [
                                        "incomeSupportExemptA",
                                        "Our family has a confirmed full-year income-support exemption from the Part A income test",
                                    ],
                                    [
                                        "incomeSupportExemptB",
                                        "The primary earner has a confirmed full-year income-support exemption from the Part B primary-earner test",
                                    ],
                                    [
                                        "maintenanceIncomeExempt",
                                        "We have a confirmed exemption from the maintenance income test",
                                    ],
                                ] as const
                            ).map(([field, label]) => (
                                <PlanningCheck
                                    key={field}
                                    label={label}
                                    checked={household[field] ?? false}
                                    onChange={(value) => update(field, value)}
                                />
                            ))}
                        </TaxDetails>

                        {state.error && (
                            <Notice role="alert">{state.error}</Notice>
                        )}

                        {estimate && (
                            <section
                                className="space-y-3"
                                aria-label="Family Tax Benefit estimate"
                            >
                                <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
                                    {(
                                        [
                                            [
                                                "Part A · annual",
                                                estimate.annualA,
                                            ],
                                            [
                                                "Part B · annual",
                                                estimate.annualB,
                                            ],
                                            [
                                                "Regular payments · fortnightly average",
                                                (estimate.annualA +
                                                    estimate.annualB) /
                                                    26,
                                            ],
                                            [
                                                "Part A year-end supplement",
                                                estimate.supplementA,
                                            ],
                                            [
                                                "Part B year-end supplement",
                                                estimate.supplementB,
                                            ],
                                            [
                                                "Total including supplements · annual",
                                                estimate.total,
                                            ],
                                            [
                                                "Family adjusted taxable income",
                                                estimate.familyAdjustedTaxableIncome,
                                            ],
                                        ] as const
                                    ).map(([label, amount]) => (
                                        <div key={label}>
                                            <dt className="text-kumo-subtle">
                                                {label}
                                            </dt>

                                            <dd className="font-medium tabular-nums">
                                                {money(amount)}
                                            </dd>
                                        </div>
                                    ))}
                                </dl>

                                <p className="text-sm text-kumo-subtle">
                                    These payments are separate from salary
                                    take-home and super. Supplements are paid
                                    after reconciliation, rather than with each
                                    fortnightly payment.
                                </p>

                                {estimate.children.map((child, index) => (
                                    <p
                                        key={child.id}
                                        className="text-sm text-kumo-subtle"
                                    >
                                        Child {index + 1}: {child.sharePercent}%
                                        FTB share.
                                        {child.reasons.length > 0
                                            ? ` ${child.reasons.join(" ")}`
                                            : ""}
                                    </p>
                                ))}

                                <TaxDetails title="Family benefit assumptions and sources">
                                    {[
                                        ...estimate.assumptions,
                                        ...estimate.limitations,
                                    ].map((text) => (
                                        <p
                                            key={text}
                                            className="text-sm text-kumo-subtle"
                                        >
                                            {text}
                                        </p>
                                    ))}

                                    <ul className="space-y-2 text-sm">
                                        {FAMILY_BENEFITS_SOURCES.map(
                                            (source) => (
                                                <li key={source.url}>
                                                    <a
                                                        className="underline underline-offset-4"
                                                        href={source.url}
                                                        target="_blank"
                                                        rel="noreferrer"
                                                    >
                                                        {source.title}
                                                    </a>
                                                </li>
                                            ),
                                        )}
                                    </ul>
                                </TaxDetails>
                            </section>
                        )}
                    </>
                )}
            </SectionContent>
        </Section>
    );
};
