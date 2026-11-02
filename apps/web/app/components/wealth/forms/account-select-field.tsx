"use client";

import type { ComponentProps } from "react";

import { AccountLabel } from "../shared/account-label";
import { SelectField } from "./select-field";

/** Text labels remain available to typeahead and form submission stays account-ID based. */
export function AccountSelectField({
    accounts,
    ...props
}: Omit<ComponentProps<typeof SelectField>, "renderItem"> & {
    accounts: readonly { id: string; institutionLogo?: string | null }[];
}) {
    const logos = new Map(
        accounts.map((account) => [account.id, account.institutionLogo]),
    );

    return (
        <SelectField
            {...props}
            renderItem={(choice) =>
                choice.value === null ? (
                    choice.label
                ) : (
                    <AccountLabel
                        name={choice.label}
                        logo={logos.get(choice.value)}
                    />
                )
            }
        />
    );
}
