import { Button } from "@repo/design-system/components/button";
import type { JSX } from "react";
import type { FamilyBenefitChild } from "@/lib/finance/family-benefits";
import { randomUUID } from "@/lib/random-uuid";
import { FormGrid } from "../../forms/form-layout";
import { SelectField } from "../../forms/select-field";
import { PlanningCheck } from "../fields/check";
import { PlanningNumber } from "../fields/number";
import type { FamilyBenefitsState } from "./use-family-benefits";

export const FamilyChildren = ({
    state,
}: {
    state: FamilyBenefitsState;
}): JSX.Element => {
    const { household, update, updateChild } = state;

    return (
        <div className="space-y-5">
            <p className="text-sm text-kumo-subtle">
                Add each child separately. Use assessed care for you and your
                current partner combined. No names or dates of birth are needed.
            </p>

            {household.children.map((child, index) => (
                <fieldset
                    key={child.id}
                    className="space-y-3 border-t border-kumo-line pt-3"
                >
                    <legend className="text-sm font-medium">
                        Child {index + 1}
                    </legend>

                    <FormGrid>
                        <PlanningNumber
                            label={`Child ${index + 1} age`}
                            required
                            value={child.age}
                            step="1"
                            max="25"
                            onValueChange={(age) =>
                                updateChild(child.id, { age })
                            }
                        />

                        <PlanningNumber
                            label={`Child ${index + 1} assessed care (%)`}
                            required
                            value={child.carePercent}
                            step="1"
                            max="100"
                            onValueChange={(carePercent) =>
                                updateChild(child.id, { carePercent })
                            }
                        />

                        <SelectField
                            label={`Child ${index + 1} maintenance action`}
                            value={child.maintenanceAction ?? "not-required"}
                            onValueChange={(value) =>
                                updateChild(child.id, {
                                    maintenanceAction:
                                        value as FamilyBenefitChild["maintenanceAction"],
                                })
                            }
                        >
                            <option value="not-required">
                                Child support action not required
                            </option>

                            <option value="met">Required action taken</option>

                            <option value="exempt">Confirmed exemption</option>

                            <option value="not-met">
                                Required action not taken
                            </option>
                        </SelectField>

                        <SelectField
                            label={`Child ${index + 1} child-support case`}
                            value={child.maintenanceCaseId ?? "none"}
                            onValueChange={(value) =>
                                updateChild(child.id, {
                                    maintenanceCaseId:
                                        value === "none" ? undefined : value,
                                })
                            }
                        >
                            <option value="none">
                                No child-support income
                            </option>

                            {household.maintenanceCases?.map(
                                (item, caseIndex) => (
                                    <option key={item.id} value={item.id}>
                                        Case {caseIndex + 1}
                                    </option>
                                ),
                            )}
                        </SelectField>
                    </FormGrid>

                    {child.age >= 16 && (
                        <PlanningCheck
                            label={`Child ${index + 1} meets senior secondary study or exemption requirements`}
                            checked={child.secondaryStudent ?? false}
                            onChange={(secondaryStudent) =>
                                updateChild(child.id, { secondaryStudent })
                            }
                        />
                    )}

                    {child.age === 18 && (
                        <PlanningCheck
                            label={`Child ${index + 1} is still in the calendar year of their 18th birthday`}
                            checked={child.age18CalendarYearEligible ?? false}
                            onChange={(age18CalendarYearEligible) =>
                                updateChild(child.id, {
                                    age18CalendarYearEligible,
                                })
                            }
                        />
                    )}

                    {child.age === 19 && (
                        <PlanningCheck
                            label={`Child ${index + 1} is still in the calendar year of their 19th birthday`}
                            checked={child.age19CalendarYearEligible ?? false}
                            onChange={(age19CalendarYearEligible) =>
                                updateChild(child.id, {
                                    age19CalendarYearEligible,
                                })
                            }
                        />
                    )}

                    <PlanningCheck
                        label={`Child ${index + 1} receives a payment that excludes Family Tax Benefit`}
                        checked={child.receivesIncomeSupport ?? false}
                        onChange={(receivesIncomeSupport) =>
                            updateChild(child.id, { receivesIncomeSupport })
                        }
                    />

                    <Button
                        type="button"
                        variant="secondary"
                        onClick={() =>
                            update(
                                "children",
                                household.children.filter(
                                    (item) => item.id !== child.id,
                                ),
                            )
                        }
                    >
                        Remove child {index + 1}
                    </Button>
                </fieldset>
            ))}

            <Button
                type="button"
                variant="secondary"
                disabled={household.children.length >= 30}
                onClick={() =>
                    update("children", [
                        ...household.children,
                        {
                            id: randomUUID(),
                            age: 0,
                            carePercent: 100,
                            maintenanceAction: "not-required",
                        },
                    ])
                }
            >
                Add child
            </Button>
        </div>
    );
};

export const FamilyMaintenance = ({
    state,
}: {
    state: FamilyBenefitsState;
}): JSX.Element => {
    const { household, update, updateCase } = state;

    return (
        <div className="space-y-5">
            <p className="text-sm text-kumo-subtle">
                Use the assessed annual child-support amount, including deemed
                private-collection entitlement. Assign the children in each case
                above. The amount is split equally between those children; an
                unequal assessed allocation needs a separate Services Australia
                assessment.
            </p>

            {household.maintenanceCases?.map((item, index) => (
                <fieldset
                    key={item.id}
                    className="space-y-3 border-t border-kumo-line pt-3"
                >
                    <legend className="text-sm font-medium">
                        Child-support case {index + 1}
                    </legend>

                    <FormGrid>
                        <PlanningNumber
                            label={`Case ${index + 1} assessable child support (AUD/year)`}
                            required
                            value={item.annualAmount}
                            onValueChange={(annualAmount) =>
                                updateCase(item.id, { annualAmount })
                            }
                        />

                        <SelectField
                            label={`Case ${index + 1} recipient`}
                            value={item.recipient}
                            onValueChange={(value) =>
                                updateCase(item.id, {
                                    recipient: value as "self" | "partner",
                                })
                            }
                        >
                            <option value="self">Me</option>

                            <option
                                value="partner"
                                disabled={!state.input.partnered}
                            >
                                My partner
                            </option>
                        </SelectField>
                    </FormGrid>

                    <Button
                        type="button"
                        variant="secondary"
                        onClick={() => {
                            update(
                                "maintenanceCases",
                                household.maintenanceCases?.filter(
                                    (entry) => entry.id !== item.id,
                                ),
                            );
                            update(
                                "children",
                                household.children.map((child) =>
                                    child.maintenanceCaseId === item.id
                                        ? {
                                              ...child,
                                              maintenanceCaseId: undefined,
                                          }
                                        : child,
                                ),
                            );
                        }}
                    >
                        Remove case {index + 1}
                    </Button>
                </fieldset>
            ))}

            <Button
                type="button"
                variant="secondary"
                disabled={(household.maintenanceCases?.length ?? 0) >= 30}
                onClick={() =>
                    update("maintenanceCases", [
                        ...(household.maintenanceCases ?? []),
                        {
                            id: randomUUID(),
                            annualAmount: 0,
                            recipient: "self",
                        },
                    ])
                }
            >
                Add child-support case
            </Button>
        </div>
    );
};
