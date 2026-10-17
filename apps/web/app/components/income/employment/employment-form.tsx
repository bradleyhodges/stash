"use client";
import { recordHref } from "@repo/database/records/links";
import { Button } from "@repo/design-system/components/kumo/components/button";
import { useIncomeChoices, useIncomeCommand } from "@/lib/income/client";
import type { Employment, IncomeState } from "@/lib/income/types";
import {
    EntryDialog,
    type EntryDialogControl,
} from "../../wealth/forms/entry-dialog";
import { AdditionalFields } from "./additional-fields";
import { EmployerFields } from "./employer-fields";
import { EmployerLogo } from "./employer-logo";
import { readEmployment } from "./input";
import { PayFields } from "./pay-fields";
export function EmploymentForm({
    state: initialState,
    employment,
    ...control
}: {
    state: IncomeState;
    employment?: Employment;
} & EntryDialogControl) {
    const choices = useIncomeChoices(initialState);
    const state = choices.state;
    const save = useIncomeCommand();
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
                        Edit employment
                    </span>
                ) : (
                    "Add employment"
                )
            }
            trigger={
                employment ? <Button variant="ghost">Edit</Button> : undefined
            }
            onSubmit={async (form, requestId) => {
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
        >
            <EmployerFields employment={employment} employer={employer} />
            <PayFields employment={employment} choices={choices} />

            <AdditionalFields employment={employment} employer={employer} />
        </EntryDialog>
    );
}
