"use client";

import {
    Avatar,
    AvatarFallback,
    AvatarImage,
} from "@repo/design-system/components/avatar";
import type { JSX } from "react";
import { useUser } from "@/app/context/user/use-user";

/** Shows the signed-in identity with initials as an avatar fallback. */
export const SidebarUser = (): JSX.Element | null => {
    const user = useUser();

    if (!user) return null;

    const [first, ...rest] = user.user?.name?.trim().split(/\s+/) ?? [];
    const initials = `${first?.charAt(0) ?? ""}${rest.at(-1)?.charAt(0) ?? ""}`;

    return (
        <div className="flex h-auto flex-row items-center gap-3 border-t border-slate-200 px-4 py-4">
            <Avatar className="h-8 w-8 rounded-lg">
                <AvatarImage
                    src={user?.user?.image ?? undefined}
                    alt={`${user?.user?.name}`}
                />

                <AvatarFallback className="rounded-lg">
                    {initials}
                </AvatarFallback>
            </Avatar>

            <div className="grid flex-1 text-left text-sm leading-tight">
                <span className="truncate font-medium">{user?.user?.name}</span>

                <span className="truncate text-xs text-muted-foreground">
                    {user?.user?.email}
                </span>
            </div>
        </div>
    );
};
