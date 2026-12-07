"use client";

import { type ReactElement, type ReactNode, useMemo } from "react";
import { UserContext, type UserContextValue } from "./context";

export const UserProvider = ({
    children,
    session,
    user,
}: UserContextValue & { children: ReactNode }): ReactElement => {
    const value = useMemo(() => ({ session, user }), [session, user]);

    return (
        <UserContext.Provider value={value}>{children}</UserContext.Provider>
    );
};
