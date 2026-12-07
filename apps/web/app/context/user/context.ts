import type { Session } from "@repo/auth";
import { createContext } from "react";
import type { User } from "@/app/utils/getUserFromSession";

export interface UserContextValue {
    session: Session | null;
    user: Omit<User, "password" | "redbark_api_key"> | null;
}

export const UserContext = createContext<UserContextValue | null>({
    session: null,
    user: null,
});
