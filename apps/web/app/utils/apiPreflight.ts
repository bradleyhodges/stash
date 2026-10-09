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
    arcjet,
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

    // Read the cloned body and run Arcjet in parallel; neither result depends on the other.
    const [
        requestBody,
        // , decision
    ] = await Promise.all([
        getRequestBody(req),
        // getArcjetDecision(request, arcjet),
    ]);

    // // If the return type is a NextResponse, return it straight away
    // if (decision instanceof NextResponse) return decision;

    const csrfRequired = shouldRequireCsrf({
        method: request.method,
        override: requireCsrf,
    });

    // If CSRF checking is enabled, validate the incoming token
    if (csrfRequired) {
        // Get the CSRF token
        const csrfToken = await getCsrfToken(req, requestBody);

        // If the CSRF token is not valid, return a 400 error
        if (!csrfToken || !(await validateCsrfToken(csrfToken))) {
            // await recordPortalSecurityEvent({
            //     eventType: "security.csrf_denied",
            //     outcome: "denied",
            //     actorType: "api",
            //     request,
            //     metadata: {
            //         reason: csrfToken ? "invalid_token" : "missing_token",
            //     },
            // });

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

    // If a schema was supplied – validate & strongly-type the request body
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
        // country: decision.ip.country,
        // region: decision.ip.region,
        // city: decision.ip.city,
        // timezone: decision.ip.timezone,
        // asn: decision.ip.asn,
        // asn_name: decision.ip.asnName,
        // service: decision.ip.service,
    });

    // Everything passed – return structured information to the caller
    return {
        // `parsedParams` is only defined when we had a schema
        params: parsedParams as ApiPreflightSuccess<TSchema>["params"],
        // arcjet: decision,
        ip: {
            ip_address: ipAddress,
            // ...decision.ip,
        },
        req: {
            ...req,
            headers: await req.headers,
        } as NextRequest & {
            headers: Awaited<Headers>;
        },
    } satisfies ApiPreflightSuccess<TSchema>;
};

// const getArcjetDecision = async (request: NextRequest, arcjet: ArcjetType) => {
//     // Run the Arcjet security middleware
//     const decision = await arcjet.protect(request);

//     // If the request is denied, return a 403 error
//     if (decision.isDenied() && process.env.NODE_ENV !== "development") {
//         // Check if the reason is that the request is rate limited
//         if (decision.reason.isRateLimit()) {
//             // await recordPortalSecurityEvent({
//             //     eventType: "security.rate_limit_denied",
//             //     outcome: "denied",
//             //     actorType: "api",
//             //     request,
//             //     metadata: {
//             //         reason: "rate_limit",
//             //     },
//             // });

//             // Return a 429 error
//             return NextResponse.json(
//                 {
//                     meta: {
//                         success: false,
//                     },
//                     errors: [
//                         {
//                             status: 429,
//                             code: "0x801129AF",
//                             title: "You've made too many requests in a short period of time and are now being rate limited.",
//                             detail: "Please try again later.",
//                             source: {
//                                 pointer: "/",
//                             },
//                         },
//                     ],
//                 },
//                 { status: 429 },
//             );
//         }

//         // Check if the reason is that the request is blocked due to the presence of a bot
//         if (decision.reason.isBot()) {
//             // await recordPortalSecurityEvent({
//             //     eventType: "security.bot_denied",
//             //     outcome: "denied",
//             //     actorType: "api",
//             //     request,
//             //     metadata: {
//             //         reason: "bot",
//             //     },
//             // });

//             // Return a 403 error
//             return NextResponse.json(
//                 {
//                     meta: {
//                         success: false,
//                     },
//                     errors: [
//                         {
//                             status: 403,
//                             code: "0x8011F578",
//                             title: "Your request was rejected by a security appliance as your traffic pattern was identified as automated or orchestrated. This resource is not available to bots.",
//                             detail: "If you believe this is an error, please contact Advena.",
//                             source: {
//                                 pointer: "/",
//                             },
//                         },
//                     ],
//                 },
//                 { status: 403 },
//             );
//         }

//         // await recordPortalSecurityEvent({
//         //     eventType: "security.request_denied",
//         //     outcome: "denied",
//         //     actorType: "api",
//         //     request,
//         //     metadata: {
//         //         reason: "arcjet",
//         //     },
//         // });

//         return NextResponse.json(
//             {
//                 meta: {
//                     success: false,
//                 },
//                 errors: [
//                     {
//                         status: 403,
//                         code: "0x8011392D",
//                         title: "Your request was automatically rejected for security reasons.",
//                         detail: "Please try again later or contact Advena if you believe this is an error.",
//                         source: {
//                             pointer: "/",
//                         },
//                     },
//                 ],
//             },
//             { status: 403 },
//         );
//     }

//     // Otherwise, we're good to go! Return the decision
//     return decision;
// };

const getCsrfToken = async (
    request: NextRequest,
    requestBody: Record<string, unknown> | null,
) => {
    // Initialise the CSRF token
    let csrfToken: string | null = null;

    // First, try to get the CSRF token from the request headers
    const csrfTokenHeader = request?.headers?.get("x-csrf-token");

    // If the CSRF token is in the header, set it
    if (csrfTokenHeader) {
        csrfToken = csrfTokenHeader;
    } else {
        // Otherwise, try to get the CSRF token from the request body
        csrfToken = requestBody?.csrfToken as string | null;
    }

    // Return the CSRF token
    return csrfToken;
};

const getRequestBody = cache(async (request: NextRequest) => {
    try {
        // Read the request body
        const requestBody = await request?.json();

        // Return the request body
        return requestBody;
    } catch (_error) {
        // If the request body is not JSON, return null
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
     * The Arcjet decision object that can be inspected for additional security metadata.
     */
    // arcjet: Awaited<ReturnType<ArcjetType["protect"]>>;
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
