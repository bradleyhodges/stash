export interface PrivateLogo {
    content: string;
    content_type: string;
    sha256: string;
}
export interface LogoAccess {
    userId(): Promise<string | null>;
    ownsMerchant(userId: string, merchantId: string): Promise<boolean>;
    load(merchantId: string): Promise<PrivateLogo | null>;
}

/** Authentication and ownership are checked even for conditional image requests. */
export async function merchantLogoResponse(
    request: Request,
    id: string,
    access: LogoAccess,
) {
    const headers = new Headers({
        "cache-control": "private, no-cache",
        vary: "Cookie",
        "x-content-type-options": "nosniff",
    });
    const user = await access.userId();
    if (!user) return new Response(null, { status: 401, headers });
    if (
        !ulidSchema.safeParse(id).success ||
        !(await access.ownsMerchant(user, id))
    )
        return new Response(null, { status: 404, headers });
    const logo = await access.load(id);
    if (!logo) return new Response(null, { status: 404, headers });
    if (
        !/^\\x(?:[0-9a-f]{2}){12,262144}$/i.test(logo.content) ||
        !["image/webp", "image/png", "image/jpeg"].includes(
            logo.content_type,
        ) ||
        !/^[a-f0-9]{64}$/.test(logo.sha256)
    )
        throw new Error("invalid_logo_encoding");
    headers.set("etag", `"${logo.sha256}"`);
    headers.set("content-type", logo.content_type);
    if (request.headers.get("if-none-match") === headers.get("etag"))
        return new Response(null, { status: 304, headers });
    return new Response(Buffer.from(logo.content.slice(2), "hex"), { headers });
}

import { ulidSchema } from "@repo/database/records/identifiers";
