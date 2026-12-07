import { createContext } from "react";

export interface CsrfContextValue {
    csrfToken: string | null;
}

export const CsrfContext = createContext<CsrfContextValue | null>({
    csrfToken: null,
});
