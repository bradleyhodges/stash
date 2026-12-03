"use client";

import type { Session } from "@repo/auth";
import type React from "react";
import { useMemo } from "react";

import type { User } from "@/app/utils/getUserFromSession";

import { UserContext } from "./context";

export const UserProvider = ({
    children,
    session,
    user,
}: {
    children: React.ReactNode;
    session: Session | null;
    user: Omit<User, "password" | "redbark_api_key"> | null;
}) => {
    const value = useMemo(() => ({ session, user }), [session, user]);

    return (
        <UserContext.Provider value={value}>{children}</UserContext.Provider>
    );
};
