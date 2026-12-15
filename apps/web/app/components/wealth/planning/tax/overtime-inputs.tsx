import { Button } from "@repo/design-system/components/button";
import type { JSX } from "react";
import type { OvertimeIncome } from "@/lib/finance/tax-planning";
import { randomUUID } from "@/lib/random-uuid";
import { FormGrid } from "../../forms/form-layout";
import { PlanningCheck } from "../fields/check";
import { PlanningNumber } from "../fields/number";
import type { TaxScenarioState } from "./use-scenario";

export const TaxOvertimeInputs = ({
    state,
}: {
    state: TaxScenarioState;
}): JSX.Element => {
    const { input, update } = state;
    const updateRow = (id: string, patch: Partial<OvertimeIncome>) =>
        update(
            "overtime",
            input.overtime.map((row) =>
                row.id === id ? { ...row, ...patch } : row,
            ),
        );

    return (
        <div className="space-y-5">
            {input.overtime.map((row, index) => (
                <fieldset key={row.id} className="space-y-4">
                    <legend className="mb-3 text-sm font-medium">
                        Overtime {index + 1}
                    </legend>

                    <FormGrid>
                        <PlanningNumber
                            label="Hours per week"
                            value={row.hours}
                            max="168"
                            onValueChange={(hours) =>
                                updateRow(row.id, { hours })
                            }
                        />

                        <PlanningNumber
                            label="Overtime rate (AUD)"
                            value={row.hourlyRate}
                            help="Enter the actual hourly rate, including any penalty multiplier."
                            onValueChange={(hourlyRate) =>
                                updateRow(row.id, { hourlyRate })
                            }
                        />

                        <PlanningNumber
                            label="Weeks worked"
                            value={row.weeks}
                            max="53"
                            onValueChange={(weeks) =>
                                updateRow(row.id, { weeks })
                            }
                        />
                    </FormGrid>

                    <PlanningCheck
                        label="This overtime attracts employer super"
                        checked={row.attractsSuper}
                        onChange={(attractsSuper) =>
                            updateRow(row.id, { attractsSuper })
                        }
                    />

                    <Button
                        type="button"
                        variant="secondary"
                        onClick={() =>
                            update(
                                "overtime",
                                input.overtime.filter(
                                    (item) => item.id !== row.id,
                                ),
                            )
                        }
                    >
                        Remove overtime {index + 1}
                    </Button>
                </fieldset>
            ))}

            <Button
                type="button"
                variant="secondary"
                disabled={input.overtime.length >= 20}
                onClick={() =>
                    update("overtime", [
                        ...input.overtime,
                        {
                            id: randomUUID(),
                            hours: 0,
                            hourlyRate: 0,
                            weeks: input.weeksPerYear,
                            attractsSuper: false,
                        },
                    ])
                }
            >
                Add overtime
            </Button>
        </div>
    );
};
