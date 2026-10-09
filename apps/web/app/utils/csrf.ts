import { cookies, headers } from "next/headers";
import {
    CSRF_COOKIE_NAME,
    CSRF_COOKIE_OPTIONS,
    createPortalCsrfToken,
    isPortalCsrfToken,
    PORTAL_CSRF_RENDER_HEADER,
    readPortalCsrfToken,
} from "@/lib/auth/csrf-token";

export const getCsrfToken = async () => {
    const cookieJar = await cookies();
    const cookieToken = readPortalCsrfToken(cookieJar.get(CSRF_COOKIE_NAME));

    if (cookieToken) {
        return cookieToken;
    }

    // The proxy sets this on the same request that issues the cookie. The
    // browser does not send that cookie back until the next request.
    const headerToken = (await headers()).get(PORTAL_CSRF_RENDER_HEADER);

    return isPortalCsrfToken(headerToken) ? headerToken : null;
};

export const issueCsrfToken = async () => {
    const cookieJar = await cookies();
    const csrfToken =
        readPortalCsrfToken(cookieJar.get(CSRF_COOKIE_NAME)) ??
        createPortalCsrfToken();

    cookieJar.set(CSRF_COOKIE_NAME, csrfToken, CSRF_COOKIE_OPTIONS);

    return csrfToken;
};

export const validateCsrfToken = async (csrfTokenToValidate: string) => {
    const cookieJar = await cookies();
    const csrfToken = readPortalCsrfToken(cookieJar.get(CSRF_COOKIE_NAME));

    return csrfToken === csrfTokenToValidate;
};
