"use client";

import type { ReactElement } from "react";
import { useUser } from "@/app/context/user/use-user";
import { TextLink } from "../../wealth/shared/text-link";

export const AccountDetails = (): ReactElement => {
    const { user } = useUser();

    return (
        <>
            <dl className="grid grid-cols-[80px_minmax(0,1fr)] gap-3 text-sm sm:grid-cols-[110px_minmax(0,1fr)] [&_dd]:wrap-break-word">
                <dt className="text-kumo-subtle">Name</dt>

                <dd>{user?.name ?? "Not provided"}</dd>

                <dt className="text-kumo-subtle">Email</dt>

                <dd>{user?.email ?? "Not provided"}</dd>
            </dl>

            <div className="flex flex-wrap gap-5 text-sm">
                <TextLink href="/settings/notifications">
                    Notifications and monthly digest
                </TextLink>

                {user?.role === "admin" && (
                    <TextLink href="/settings/application">
                        Application settings
                    </TextLink>
                )}
            </div>
        </>
    );
};
