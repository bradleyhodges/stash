"use client";

import { use } from "react";
import { UserContext, type UserContextValue } from "./context";

type AuthenticatedUserContext = UserContextValue & {
    session: NonNullable<UserContextValue["session"]>;
};

/**
 * Reads the active session and its browser-safe user record.
 *
 * @returns The required session and the user record, when available.
 * @throws {Error} If the caller has no active session.
 */
export const useUser = (): AuthenticatedUserContext => {
    const context = use(UserContext);
    if (!context) throw new Error("useUser must be used within UserProvider");
    if (!context.session) throw new Error("Session not found");

    return {
        session: context.session,
        user: context.user,
    };
};
