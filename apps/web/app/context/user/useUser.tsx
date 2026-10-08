"use client";

import type { Session } from "@repo/auth";
import { use } from "react";
import type { Employee } from "@/app/utils/getEmployeeFromId";
import { UserContext } from "./context";

export const useUser = () => {
    const context = use(UserContext);
    if (!context) throw new Error("useUser must be used within UserProvider");
    if (!context.session) throw new Error("Session not found");

    return {
        session: context.session as NonNullable<Session>,
        employee: context.employee as NonNullable<Employee>,
    };
};
