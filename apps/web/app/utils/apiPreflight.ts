import ip from "@arcjet/ip";
import type { ArcjetNext } from "@repo/security";
import { setContext, setTag } from "@sentry/nextjs";
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { cache } from "react";
import type { z } from "zod/v4";
import { shouldRequireCsrf } from "@/app/utils/apiPreflightCsrfPolicy";
import { validateCsrfToken } from "@/app/utils/csrf";

export const apiPreflight = async <
    TSchema extends z.Schema | undefined = undefined,
>({
    request,
    params,
    requireCsrf,
}: {
    request: NextRequest;
    arcjet: ArcjetType | undefined;
    params?: TSchema;
    requireCsrf?: boolean;
}): Promise<ApiPreflightReturn<TSchema>> => {
    // We initialise to `undefined` and cast so TypeScript understands it satisfies the conditional type.
    let parsedParams = undefined as unknown as TSchema extends z.Schema
        ? z.infer<TSchema>
        : undefined;

    // Make a copy of the request (so the caller can still consume the body)
    const req = request.clone() as NextRequest;

    const requestBody = await getRequestBody(req);

    const csrfRequired = shouldRequireCsrf({
        method: request.method,
        override: requireCsrf,
    });

    if (csrfRequired) {
        const csrfToken = await getCsrfToken(req, requestBody);

        if (!csrfToken || !(await validateCsrfToken(csrfToken))) {
            return NextResponse.json(
                {
                    meta: {
                        success: false,
                    },
                    errors: [
                        {
                            status: 400,
                            code: "0x801174EE",
                            title: "The supplied CSRF token is not valid.",
                            detail: "Reload the page and try again.",
                            source: {
                                pointer: "/",
                            },
                        },
                    ],
                },
                { status: 400 },
            );
        }
    }

    if (params) {
        const validation = (params as z.Schema).safeParse(requestBody);

        if (!validation.success) {
            const error = validation.error.issues.find(
                (issue) => issue.path.length > 0,
            );

            return NextResponse.json(
                {
                    meta: {
                        success: false,
                    },
                    errors: [
                        {
                            status: 400,
                            code: "0x801377C0",
                            title: `${error?.message} (${String(error?.path?.[0]) ?? "Parameter"})`,
                            detail: "Please try again.",
                            source: {
                                pointer: "/",
                            },
                        },
                    ],
                },
                { status: 400 },
            );
        }

        // At this point we know validation succeeded and can safely cast
        parsedParams = validation.data as unknown as TSchema extends z.Schema
            ? z.infer<TSchema>
            : undefined;
    }

    // Resolve the caller's IP address using Arcjet's helper first, then common headers
    const ipAddress =
        ip(request, {
            platform: "cloudflare",
        }) ||
        req.headers.get("x-real-ip") ||
        req.headers.get("x-forwarded-for");

    setTag("http.method", request.method);
    setTag("http.route", request.nextUrl.pathname);
    setContext("portal_request", {
        method: request.method,
        path: request.nextUrl.pathname,
        ip_address: ipAddress,
    });

    return {
        // `parsedParams` is only defined when we had a schema
        params: parsedParams as ApiPreflightSuccess<TSchema>["params"],
        ip: {
            ip_address: ipAddress,
        },
        req: {
            ...req,
            headers: await req.headers,
        } as NextRequest & {
            headers: Awaited<Headers>;
        },
    } satisfies ApiPreflightSuccess<TSchema>;
};

const getCsrfToken = async (
    request: NextRequest,
    requestBody: Record<string, unknown> | null,
) => {
    let csrfToken: string | null = null;

    const csrfTokenHeader = request?.headers?.get("x-csrf-token");

    if (csrfTokenHeader) {
        csrfToken = csrfTokenHeader;
    } else {
        csrfToken = requestBody?.csrfToken as string | null;
    }

    return csrfToken;
};

const getRequestBody = cache(async (request: NextRequest) => {
    try {
        const requestBody = await request?.json();

        return requestBody;
    } catch (_error) {
        return null;
    }
});

// biome-ignore lint/complexity/noBannedTypes: This is a generic type that is used to create the arcjet object
type ArcjetType = ArcjetNext<{}>;

export type ApiPreflightSuccess<
    TSchema extends z.Schema | undefined = undefined,
> = {
    /**
     * The validated request parameters (or `undefined` if no schema was supplied).
     */
    params: TSchema extends z.Schema ? z.infer<TSchema> : undefined;
    /**
     * Best-effort resolved IP address for the caller.
     */
    ip: {
        ip_address: string | null;
    } & Pick<
        Awaited<ReturnType<ArcjetType["protect"]>>["ip"],
        | "latitude"
        | "longitude"
        | "accuracyRadius"
        | "timezone"
        | "postalCode"
        | "city"
        | "region"
        | "country"
        | "continent"
        | "asn"
        | "asnName"
        | "asnDomain"
        | "asnType"
        | "asnCountry"
        | "service"
    >;
    /**
     * A cloned instance of the original NextRequest so callers can continue to consume the body.
     */
    req: NextRequest & {
        headers: Awaited<Headers>;
    };
};

export type ApiPreflightReturn<
    TSchema extends z.Schema | undefined = undefined,
> = NextResponse | ApiPreflightSuccess<TSchema>;
