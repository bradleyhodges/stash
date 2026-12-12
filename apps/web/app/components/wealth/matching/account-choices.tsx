import { Button } from "@repo/design-system/components/button";
import { Checkbox } from "@repo/design-system/components/checkbox";
import type { JSX } from "react";
import { useId } from "react";
import { useBillMatchingRules } from "@/lib/wealth/bill-matching";
import { AccountLabel } from "../shared/account-label";

/**
 * Lets the user select any number of tracked accounts for one side of a payment.
 *
 * @param props - The accessible group label, selected accounts and update callback.
 *
 * @returns The choices with any previously selected, unavailable accounts still removable.
 */
export const MatchingAccountChoices = ({
    label,
    selected,
    onChange,
}: {
    label: string;
    selected: string[];
    onChange: (ids: string[]) => void;
}): JSX.Element => {
    const id = useId();
    const accounts = useBillMatchingRules();

    if (!accounts.data && accounts.isPending)
        return (
            <p role="status" className="text-xs text-kumo-subtle">
                Loading tracked accounts…
            </p>
        );

    if (!accounts.data && accounts.error)
        return (
            <div className="space-y-2">
                <p role="alert" className="text-xs text-destructive">
                    Tracked accounts could not be loaded.
                </p>

                <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => void accounts.refetch()}
                >
                    Try again
                </Button>
            </div>
        );

    // Keep stale selections visible so an edited rule cannot silently lose them
    const tracked = accounts.data?.accounts ?? [];
    const known = new Set(tracked.map((account) => account.id));
    const choices = [
        ...tracked,
        ...selected
            .filter((accountId) => !known.has(accountId))
            .map((accountId) => ({
                id: accountId,
                name: "Unavailable account",
                institutionLogo: null,
                lastFour: null,
            })),
    ];
    if (!choices.length)
        return (
            <p className="text-xs text-kumo-subtle">
                No tracked accounts are available.
            </p>
        );

    return (
        <div
            role="group"
            aria-label={label}
            className="max-h-48 overflow-y-auto py-1"
        >
            {choices.map((account) => {
                const controlId = `${id}-${account.id}`;
                const name = account.lastFour
                    ? `${account.name} · ${account.lastFour}`
                    : account.name;

                return (
                    <label
                        key={account.id}
                        htmlFor={controlId}
                        className="flex min-h-8 cursor-pointer items-center gap-3 px-2 text-sm"
                    >
                        <Checkbox
                            id={controlId}
                            checked={selected.includes(account.id)}
                            onCheckedChange={(checked) =>
                                onChange(
                                    checked
                                        ? [...selected, account.id]
                                        : selected.filter(
                                              (accountId) =>
                                                  accountId !== account.id,
                                          ),
                                )
                            }
                        />

                        <AccountLabel
                            name={name}
                            logo={account.institutionLogo}
                        />
                    </label>
                );
            })}
        </div>
    );
};
