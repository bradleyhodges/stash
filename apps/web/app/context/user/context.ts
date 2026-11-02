import type { Session } from "@repo/auth";
import { createContext } from "react";

import type { User } from "@/app/utils/getUserFromSession";

export const UserContext = createContext<{
    session: Session | null;
    user: Omit<User, "password" | "redbark_api_key"> | null;
} | null>({
    session: null,
    user: null,
});
