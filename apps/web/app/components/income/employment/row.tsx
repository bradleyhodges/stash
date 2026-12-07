import { cn } from "@repo/design-system/lib/utils";
import type { ReactElement } from "react";
import type { IncomeState } from "@/lib/income/types";
import { dateLabel, money } from "@/lib/wealth/format";
import styles from "../../wealth/accounts/row.module.css";
import { payFrequencyLabel } from "../shared/pay-frequency";
import { EmploymentActions } from "./actions";
import { EmployerLogo } from "./employer-logo";
import { EmploymentStatusBadge } from "./status";

/** Displays an employment record with its employer, pay cadence, current status and available actions. */
export const EmploymentRow = ({
    employment,
    employer,
    state,
    ...props
}: {
    employment: IncomeState["employments"][number];
    employer?: IncomeState["employers"][number] | undefined;
    state: IncomeState;
} & React.HTMLAttributes<HTMLDivElement>): ReactElement => {
    return (
        <div
            className="relative border-b border-b-kumo-line/60 last:border-0"
            {...props}
        >
            <div
                className={cn(
                    "group text-body relative isolate grid min-h-(--row-h,3rem) scroll-mt-6 grid-cols-(--cols) items-center gap-2 px-4 py-2 text-base transition-colors xl:gap-6",
                    styles.row,
                )}
            >
                <span className="space-1.5 flex min-w-0 items-center gap-2">
                    <EmployerLogo
                        id={employment.employerId}
                        domain={employment.employer?.domain ?? employer?.domain}
                    />

                    <div className="flex flex-col gap-1 font-medium wrap-break-word">
                        <span className="truncate leading-none text-ellipsis">
                            {employment.employerName ?? "Employer not set"}
                        </span>

                        <span className="truncate text-sm leading-none font-normal text-ellipsis text-kumo-subtle">
                            Since {dateLabel(employment.startDate)}
                        </span>
                    </div>
                </span>

                <span className="flex items-center gap-1 leading-none font-medium">
                    <EmploymentStatusBadge status={employment.status} />
                </span>

                <span className="hidden font-medium xl:block">
                    {payFrequencyLabel(employment.payFrequency)}
                </span>

                <span className="hidden text-kumo-subtle xl:block">
                    {employment.annualSalary === null
                        ? "Not set"
                        : money(employment.annualSalary, employment.currency)}
                </span>

                <span className="hidden text-kumo-subtle xl:block">
                    {employment.netPay === null
                        ? "Not set"
                        : money(employment.netPay, employment.currency)}
                </span>

                <div className="flex justify-end gap-1">
                    <EmploymentActions employment={employment} state={state} />
                </div>
            </div>
        </div>
    );
};
