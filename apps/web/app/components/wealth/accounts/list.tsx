import { Button } from "@repo/design-system/components/button";
import type { ReactElement } from "react";
import { useUser } from "@/app/context/user/use-user";
import type { BankAccount } from "@/lib/wealth/types";
import { EmptyState } from "../shared/empty-state";
import { AccountGroup } from "./group";

interface AccountsListProps {
    groups: [string, BankAccount[]][];
    hasAccounts: boolean;
    collapsed: string[];
    onToggle: (institution: string) => void;
    onReset: () => void;
}

/**
 * Shows grouped accounts and distinguishes an empty account list from a filter with no
 * matches.
 *
 * @param props - The grouped accounts, collapse state and reset actions.
 */
export const AccountsList = ({
    groups,
    hasAccounts,
    collapsed,
    onToggle,
    onReset,
}: AccountsListProps): ReactElement => {
    const { user } = useUser();
    const collapsedGroups = new Set(collapsed);

    if (!groups.length)
        return (
            <EmptyState
                title={
                    hasAccounts
                        ? "No accounts match these filters"
                        : "No bank accounts yet"
                }
                description={
                    hasAccounts
                        ? "Try another account name or clear the filters. Filters apply to the current page."
                        : "Your accounts appear here after the first bank-feed synchronisation."
                }
                action={
                    hasAccounts ? (
                        <Button variant="secondary" onClick={onReset}>
                            Clear filters
                        </Button>
                    ) : undefined
                }
            />
        );

    return (
        <div className="p-1">
            <div className="flex w-full flex-col">
                {groups.map(([institution, accounts]) => (
                    <AccountGroup
                        key={institution}
                        institution={institution}
                        accounts={accounts}
                        collapsed={collapsedGroups.has(institution)}
                        onToggle={() => onToggle(institution)}
                        preferredCurrency={user?.currency}
                    />
                ))}
            </div>
        </div>
    );
};
