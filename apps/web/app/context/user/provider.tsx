"use client";

import type { Session } from "@repo/auth";
import { setSentryUserContext } from "@repo/observability/user";
import type React from "react";
import { useEffect, useMemo } from "react";
import type { Employee } from "@/app/utils/getEmployeeFromId";
import { UserContext } from "./context";

export const UserProvider = ({
    children,
    session,
    employee,
}: {
    children: React.ReactNode;
    session: Session | null;
    employee: Employee | null;
}) => {
    const value = useMemo(() => ({ session, employee }), [session, employee]);

    useEffect(() => {
        setSentryUserContext(
            session
                ? {
                      id: session.user.upn,
                      email: session.user.email,
                      name: session.user.name,
                  }
                : null,
        );

        return () => setSentryUserContext(null);
    }, [session]);

    return (
        <UserContext.Provider value={value}>{children}</UserContext.Provider>
    );
};
