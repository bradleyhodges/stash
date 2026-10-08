import type { Session } from "@repo/auth";
import { createContext } from "react";
import type { Employee } from "@/app/utils/getEmployeeFromId";

export const UserContext = createContext<{
    session: Session | null;
    employee: Employee | null;
} | null>({
    session: null,
    employee: null,
});
