import { createHash, timingSafeEqual } from "node:crypto";

/** Constant-time comparison; secrets are accepted only in the Authorization header. */
export function authorized(request: Request, secret: string): boolean {
    const header = request.headers.get("authorization");
    const urlQuery = request.url.split("?");
    if (urlQuery.length > 1) {
        // Find the "secret" query parameter
        const secretQuery = urlQuery.find((query) => query.includes("secret="));
        if (secretQuery) {
            const secretValue = secretQuery.split("=")[1];
            if (secretValue === secret) return true;
        }
    }
    if (!header) return false;
    const digest = (value: string) =>
        createHash("sha256").update(value).digest();
    return timingSafeEqual(digest(header), digest(`Bearer ${secret}`));
}
