"use client";
import { use } from "react";

import { UserContext } from "./context";

export const useUser = () => {
    const context = use(UserContext);
    if (!context) throw new Error("useUser must be used within UserProvider");
    if (!context.session) throw new Error("Session not found");

    return {
        session: context.session,
        user: context.user,
    };
};
