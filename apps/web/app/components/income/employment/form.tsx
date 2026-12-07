"use client";

import { Button } from "@repo/design-system/components/kumo/components/button";
import { recordHref } from "@repo/shared/records/links";
import type { ReactElement } from "react";
import { useState } from "react";
import { useIncomeChoices, useIncomeCommand } from "@/lib/income/client";
import type { Employment, IncomeState } from "@/lib/income/types";
import {
    EntryDialog,
    type EntryDialogControl,
} from "../../wealth/forms/entry-dialog";
import { ViewTabsList, ViewTabsPanel } from "../../wealth/shared/view-tabs";
import { BonusFields } from "./bonus-fields";
import {
    type EmploymentDialogSection,
    employmentDialogSections,
} from "./dialog-sections";
import { EmployerFields } from "./employer-fields";
import { EmployerLogo } from "./employer-logo";
import { readEmployment, validateEmployment } from "./input";
import { PayFields } from "./pay-fields";
import { TaxFields } from "./tax-fields";

/** Maps the payroll wizard to an employment command and shows field errors on the appropriate tab. */
export const EmploymentForm = ({
    state: initialState,
    employment,
    trigger,
    ...control
}: {
    state: IncomeState;
    employment?: Employment;
    trigger?: ReactElement;
} & EntryDialogControl): ReactElement => {
    const choices = useIncomeChoices(initialState, "employment");
    const state = choices.state;
    const save = useIncomeCommand();
    const [section, setSection] = useState<EmploymentDialogSection>("employer");

    // Resolve the employer from the edited record before falling back to the loaded choices
    const employer =
        employment?.employer ??
        state.employers.find((row) => row.id === employment?.employerId);

    return (
        <EntryDialog
            url={recordHref("employment", employment?.id ?? "new")}
            returnUrl={"/income#employment"}
            {...control}
            title={
                employment ? (
                    <span className="flex items-center gap-3">
                        <EmployerLogo
                            id={employer?.id ?? employment.employerId}
                            domain={employer?.domain}
                        />
                        Edit {employment?.employerName ?? "Employment"}
                    </span>
                ) : (
                    "Add employment"
                )
            }
            trigger={
                trigger ??
                (employment ? <Button variant="ghost">Edit</Button> : undefined)
            }
            onSubmit={async (form, requestId) => {
                // Preserve the command request ID for repeated submissions or retries
                const input = readEmployment(form, employer);
                await save(
                    employment
                        ? {
                              action: "employment.update",
                              id: employment.id,
                              employment: input,
                              requestId,
                          }
                        : {
                              action: "employment.create",
                              employment: input,
                              requestId,
                          },
                );
            }}
            validate={(form) => validateEmployment(form, employer)}
            onOpen={() => setSection("employer")}
            tabsConfig={{
                value: section,
                onValueChange: setSection,
            }}
            tabsList={
                <ViewTabsList
                    label="Employment details"
                    items={Object.entries(employmentDialogSections).map(
                        ([key, label]) => ({
                            value: key,
                            label: label,
                        }),
                    )}
                    className="z-10 flex h-10.5 shrink-0"
                    triggerClassName="px-3 sm:px-6"
                />
            }
            fieldsetClassName="min-h-0 flex-1 space-y-6 overflow-y-auto overscroll-contain px-5 py-5 sm:px-6"
        >
            <ViewTabsPanel
                key="employer"
                value="employer"
                className="space-y-5"
                noWorkspaceStyles
            >
                <EmployerFields employment={employment} employer={employer} />
            </ViewTabsPanel>

            <ViewTabsPanel
                key="pay"
                value="pay"
                className="space-y-5"
                noWorkspaceStyles
            >
                <PayFields employment={employment} choices={choices} />
            </ViewTabsPanel>

            <ViewTabsPanel
                key="bonus"
                value="bonus"
                className="space-y-5"
                noWorkspaceStyles
            >
                <BonusFields employment={employment} />
            </ViewTabsPanel>

            <ViewTabsPanel
                key="tax"
                value="tax"
                className="space-y-5"
                noWorkspaceStyles
            >
                <TaxFields employment={employment} />
            </ViewTabsPanel>
        </EntryDialog>
    );
};
