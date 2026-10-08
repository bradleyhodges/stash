"use client";

import {
    Avatar,
    AvatarFallback,
    AvatarImage,
} from "@repo/design-system/components/ui/avatar";
import { useUser } from "@/app/context/user/useUser";

export const SidebarUser = () => {
    const user = useUser();

    if (!user) return null;

    return (
        <div className="flex h-auto flex-row items-center gap-3 border-slate-200 border-t px-4 py-4">
            <Avatar className="h-8 w-8 rounded-lg">
                <AvatarImage
                    src={user?.user?.image ?? undefined}
                    alt={`${user?.user?.name}`}
                />
                <AvatarFallback className="rounded-lg">
                    {(user?.user?.name?.charAt(0) ?? "") +
                        (user?.user?.name?.charAt(0) ?? "")}
                </AvatarFallback>
            </Avatar>

            <div className="grid flex-1 text-left text-sm leading-tight">
                <span className="truncate font-medium">{user?.user?.name}</span>
                <span className="truncate text-muted-foreground text-xs">
                    {user?.user?.email}
                </span>
            </div>
        </div>
    );
};
