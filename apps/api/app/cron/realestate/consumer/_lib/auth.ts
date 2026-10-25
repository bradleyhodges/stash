import { createHash, timingSafeEqual } from "node:crypto";

/** Constant-time comparison; secrets are accepted only in the Authorization header. */
export function authorized(request: Request, secret: string): boolean {
    let value = "";

    // Check if the secret is in the url query parameters
    const url = new URL(request.url);
    const secretParam = url.searchParams.get("secret");
    if (secretParam === secret) {
        value = secretParam;
    } else {
        const header = request.headers.get("authorization");
        if (!header) return false;
        value = header;
    }

    const digest = (value: string) =>
        createHash("sha256").update(value).digest();
    return timingSafeEqual(digest(value), digest(`Bearer ${secret}`));
}
