"use client";

import type { Session } from "@repo/auth";
// import { setSentryUserContext } from "@repo/observability/user";
import type React from "react";
import { useEffect, useMemo } from "react";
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

    // useEffect(() => {
    //     setSentryUserContext(
    //         session
    //             ? {
    //                   id: session.user?.id,
    //                   email: session.user.email,
    //                   name: session.user.name,
    //               }
    //             : null,
    //     );

    //     return () => setSentryUserContext(null);
    // }, [session]);

    return (
        <UserContext.Provider value={value}>{children}</UserContext.Provider>
    );
};
