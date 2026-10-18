import { InfoPopover } from "../shared/info-popover";
import { Workspace } from "../shared/workspace";
import { SuperContent } from "./super-content";
import { SuperDialog } from "./super-dialog";

export function SuperPage() {
    return (
        <Workspace refined title="Superannuation" actions={<SuperDialog />}>
            <SuperContent
                headers={{
                    superAccounts: (
                        <header className="flex items-center gap-1">
                            <h2 className="font-bold text-lg tracking-tight">
                                Your super accounts
                            </h2>
                            <InfoPopover title="Your super accounts">
                                Use the balance from your latest statement,
                                including investment returns, fees and
                                insurance. Update it when a new statement
                                arrives.
                            </InfoPopover>
                        </header>
                    ),
                    superContributions: (
                        <header>
                            <h2 className="font-bold text-lg tracking-tight">
                                Contribution history
                            </h2>
                            <p className="mt-1 text-kumo-subtle text-sm">
                                Employer, salary sacrifice and personal
                                contributions to your funds.
                            </p>
                        </header>
                    ),
                }}
                notice={
                    <p className="text-kumo-subtle text-xs leading-5">
                        Net worth uses your recorded statement balances.
                        Contributions are tracked separately and do not change
                        those balances.
                    </p>
                }
            />
        </Workspace>
    );
}
