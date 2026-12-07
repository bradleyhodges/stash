"use client";

import { Button } from "@repo/design-system/components/kumo/components/button";
import { recordHref } from "@repo/shared/records/links";
import { IconPencil } from "@tabler/icons-react";
import type { ReactElement } from "react";
import { useWealthCommand } from "@/lib/wealth/client";
import type { BankAccount } from "@/lib/wealth/types";
import { EntryDialog, type EntryDialogControl } from "../forms/entry-dialog";
import { Field } from "../forms/field";
import { fieldText } from "../forms/values";
import { AccountLabel } from "../shared/account-label";

export const AccountNicknameDialog = ({
    account,
    ...control
}: { account: BankAccount } & EntryDialogControl): ReactElement => {
    const save = useWealthCommand();

    return (
        <EntryDialog
            url={recordHref("account", account.id)}
            returnUrl={"/accounts"}
            {...control}
            title="Account nickname"
            description="Use a name you'll recognise throughout Stash."
            successMessage="Account nickname saved"
            trigger={
                <Button
                    variant="ghost"
                    shape="square"
                    aria-label={`Nickname ${account.name}`}
                    title="Set account nickname"
                    icon={<IconPencil className="size-4" />}
                />
            }
            onSubmit={(form, requestId) =>
                save({
                    action: "account.nickname",
                    requestId,
                    id: account.id,
                    nickname: fieldText(form, "nickname") || null,
                })
            }
        >
            <p className="text-sm text-kumo-subtle">
                Bank name:{" "}
                <AccountLabel
                    name={account.bankName ?? account.name}
                    logo={account.institutionLogo}
                />
            </p>

            <Field
                label="Nickname"
                name="nickname"
                defaultValue={account.nickname ?? ""}
                maxLength={80}
                autoComplete="off"
                hint="Leave blank to use the bank name."
            />
        </EntryDialog>
    );
};
