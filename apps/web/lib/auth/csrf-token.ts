import { customAlphabet } from "nanoid";

export const CSRF_COOKIE_NAME = "csrfToken";
export const PORTAL_CSRF_HEADER = "x-portal-csrf-token";
export const PORTAL_CSRF_RENDER_HEADER = "x-portal-csrf-render-token";
export const CSRF_TOKEN_LENGTH = 128;

export const CSRF_COOKIE_OPTIONS = {
    httpOnly: true,
    maxAge: 60 * 60 * 24,
    path: "/",
    sameSite: "strict",
    secure: true,
} as const;

const createToken = customAlphabet(
    "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz",
    CSRF_TOKEN_LENGTH,
);

export const isPortalCsrfToken = (value: unknown): value is string =>
    typeof value === "string" &&
    value.length === CSRF_TOKEN_LENGTH &&
    /^[0-9A-Za-z]+$/.test(value);

export const readPortalCsrfToken = (
    cookie: { value: string } | null | undefined,
) => (isPortalCsrfToken(cookie?.value) ? cookie.value : null);

export const createPortalCsrfToken = () => createToken();

export const resolvePortalCsrfToken = (cookieValue: string | undefined) => {
    const existing = readPortalCsrfToken(
        cookieValue === undefined ? undefined : { value: cookieValue },
    );

    if (existing) {
        return { token: existing, issued: false as const };
    }

    return { token: createPortalCsrfToken(), issued: true as const };
};

/** Only the rendering fallback is injected; submitted CSRF evidence must remain untouched. */
export function portalCsrfRequestHeaders(incoming: Headers, token: string) {
    const headers = new Headers(incoming);
    headers.set(PORTAL_CSRF_RENDER_HEADER, token);

    return headers;
}
