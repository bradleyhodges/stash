import { createHash, timingSafeEqual } from "node:crypto";

/** Constant-time comparison; secrets are accepted only in the Authorization header. */
export function authorized(request: Request, secret: string): boolean {
    const header = request.headers.get("authorization");
    if (!header) return false;
    const digest = (value: string) =>
        createHash("sha256").update(value).digest();
    return timingSafeEqual(digest(header), digest(`Bearer ${secret}`));
}
