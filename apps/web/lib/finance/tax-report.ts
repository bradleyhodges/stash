import {
    FAMILY_BENEFITS_RULES_VERSION,
    FAMILY_BENEFITS_SOURCES,
    type FamilyBenefitsEstimate,
    type FamilyBenefitsInput,
} from "./family-benefits";
import type { TaxPlanningEstimate, TaxPlanningInput } from "./tax-planning";
import { TAX_PLANNING_SOURCES } from "./tax-planning-sources";

export type TaxReportRow = readonly [string, string | number];
export interface FamilyBenefitReport {
    input: FamilyBenefitsInput;
    estimate: FamilyBenefitsEstimate | null;
}
const label = (key: string) =>
    key.replace(/[A-Z]/g, (letter) => ` ${letter.toLowerCase()}`);

/** Exports the assumptions with their result so saved estimates remain interpretable. */
export function taxReportRows(
    input: TaxPlanningInput,
    estimate: TaxPlanningEstimate,
    family?: FamilyBenefitReport,
): TaxReportRow[] {
    const rows: TaxReportRow[] = [
        ["Stash tax planning estimate", input.year],
        ["Currency", "AUD"],
        ["Calculation version", estimate.version],
        [
            "Basis",
            "Annual estimate; period figures are averages, not payroll withholding.",
        ],
        ["Cash income", estimate.cashIncome],
        ["Taxable income", estimate.taxableIncome],
        ["Income tax after offsets", estimate.incomeTax],
        ["Medicare levy", estimate.medicareLevy],
        ["Medicare levy surcharge", estimate.medicareSurcharge],
        ["Student loan repayment", estimate.helpRepayment],
        ["Annual tax liability", estimate.annualTaxLiability],
        ["Annual cash after tax and contributions", estimate.annualTakeHome],
        ["Monthly average cash", estimate.monthlyTakeHome],
        ["Fortnightly average cash", estimate.fortnightlyTakeHome],
        ["Weekly average cash", estimate.weeklyTakeHome],
        ["Net super contributions", estimate.netSuper],
        ["Entered annual withholding", input.annualTaxPaid],
        [
            "Estimated refund (negative means additional tax)",
            estimate.estimatedRefund,
        ],
        ...estimate.warnings.map((warning): TaxReportRow => [
            "Assumption",
            warning,
        ]),
        ["Inputs", ""],
    ];
    for (const [key, value] of Object.entries(input)) {
        if (key === "overtime") continue;
        rows.push([
            label(key),
            typeof value === "boolean" ? (value ? "Yes" : "No") : String(value),
        ]);
    }
    input.overtime.forEach(({ id: _id, ...entry }, index) => {
        for (const [key, value] of Object.entries(entry))
            rows.push([`Overtime ${index + 1}: ${label(key)}`, String(value)]);
    });
    rows.push(
        ...TAX_PLANNING_SOURCES.map((source): TaxReportRow => [
            source.title,
            source.url,
        ]),
    );
    if (family) {
        rows.push([
            "Family Tax Benefit version",
            FAMILY_BENEFITS_RULES_VERSION,
        ]);
        for (const [key, value] of Object.entries(family.input)) {
            if (key === "children" || key === "maintenanceCases") continue;
            rows.push([`FTB ${label(key)}`, String(value)]);
        }
        family.input.children.forEach(
            ({ id: _id, maintenanceCaseId, ...child }, index) => {
                for (const [key, value] of Object.entries(child))
                    rows.push([
                        `FTB child ${index + 1} ${label(key)}`,
                        String(value),
                    ]);
                const caseIndex =
                    family.input.maintenanceCases?.findIndex(
                        (item) => item.id === maintenanceCaseId,
                    ) ?? -1;
                rows.push([
                    `FTB child ${index + 1} support case`,
                    caseIndex < 0 ? "None" : String(caseIndex + 1),
                ]);
            },
        );
        family.input.maintenanceCases?.forEach((item, index) => {
            rows.push(
                [
                    `FTB support case ${index + 1} annual amount`,
                    item.annualAmount,
                ],
                [`FTB support case ${index + 1} recipient`, item.recipient],
            );
        });
        if (family.estimate) {
            rows.push(
                [
                    "FTB Part A annual excluding supplement",
                    family.estimate.annualA,
                ],
                [
                    "FTB Part B annual excluding supplement",
                    family.estimate.annualB,
                ],
                ["FTB year-end supplements", family.estimate.supplements],
                ["FTB annual including supplements", family.estimate.total],
            );
            for (const text of [
                ...family.estimate.assumptions,
                ...family.estimate.limitations,
            ])
                rows.push(["FTB assumption", text]);
        } else
            rows.push([
                "FTB result",
                "Unavailable: correct the household inputs before relying on an estimate.",
            ]);
        rows.push(
            ...FAMILY_BENEFITS_SOURCES.map((source): TaxReportRow => [
                source.title,
                source.url,
            ]),
        );
    }
    return rows;
}

export function taxReportText(rows: TaxReportRow[]): string {
    return rows
        .map(
            ([key, value]) =>
                `${key}: ${typeof value === "number" ? value.toFixed(2) : value}`,
        )
        .join("\n");
}

/** Quote every cell and neutralize spreadsheet formulas without changing signed numeric amounts. */
export function taxReportCsv(rows: TaxReportRow[]): string {
    const cell = (value: string | number) => {
        const text =
            typeof value === "number"
                ? value.toFixed(2)
                : /^[\s]*[=+@-]/.test(value)
                  ? `'${value}`
                  : value;
        return `"${text.replaceAll('"', '""')}"`;
    };
    return [
        "Description,Value",
        ...rows.map((row) => row.map(cell).join(",")),
    ].join("\r\n");
}
