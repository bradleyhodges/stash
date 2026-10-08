import { createContext } from "react";

export const CsrfContext = createContext<{
    csrfToken: string | null;
} | null>({
    csrfToken: null,
});
