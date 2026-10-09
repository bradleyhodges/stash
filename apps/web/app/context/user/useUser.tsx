"use client";

import type { Session } from "@repo/auth";
import { use } from "react";
import type { User } from "@/app/utils/getUserFromSession";
import { UserContext } from "./context";

export const useUser = () => {
    const context = use(UserContext);
    if (!context) throw new Error("useUser must be used within UserProvider");
    if (!context.session) throw new Error("Session not found");

    return {
        session: context.session as NonNullable<Session>,
        user: context.user as NonNullable<User> | null,
    };
};
