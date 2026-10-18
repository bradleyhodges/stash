import { keys as auth } from "@repo/auth/keys";
import { keys as database } from "@repo/database/keys";
import { keys as observability } from "@repo/observability/keys";
import { keys as security } from "@repo/security/keys";
import { licenseKeySchema } from "@repo/setup/license/schema";
import { createEnv } from "@t3-oss/env-nextjs";
import { z } from "zod/v4";

export const env = createEnv({
    extends: [auth(), database(), observability(), security()],
    server: {
        // SECRET_XERO_API_SECRET: z.string(),
        // SECRET_XERO_API_TENANT_ID: z.string(),
        // SECRET_CLOUDFLARE_WAF_BYPASS_HEADER_KEY: z.string(),
        // SECRET_CLOUDFLARE_PKI_GENERICCLIENT_CERT: z.string(),
        // SECRET_CLOUDFLARE_PKI_GENERICCLIENT_KEY: z.string(),
        // SECRET_GOOGLEAPIS_APIKEY: z.string(),
        SECRET_HEALTHCHECK_AUTH_KEY: z.string().min(16).optional(),
        // SECRET_ABR_LOOKUP_GUID: z.string().optional(),
        // AUTH_ALLOWED_CALLBACK_HOST_PATTERNS: z.string().optional(),
        // TWILIO_ACCOUNT_SID: z
        //     .string()
        //     .regex(/^AC[0-9a-fA-F]{32}$/)
        //     .optional(),
        // TWILIO_AUTH_TOKEN: z.string().min(1).optional(),
        // TWILIO_PROXY_SERVICE_SID: z
        //     .string()
        //     .regex(/^KS[0-9a-fA-F]{32}$/)
        //     .optional(),
        STASH_PRO_PRODUCT_KEY: licenseKeySchema.optional(),
    },
    client: {
        // NEXT_PUBLIC_TURNSTILE_SITE_KEY: z.string(),
        NEXT_PUBLIC_BRANDFETCH_CLIENT_ID: z.string().trim().min(1).optional(),
        NEXT_PUBLIC_DOCS_URL: z
            .url()
            .optional()
            .default("https://docs.usestash.net"),
    },
    runtimeEnv: {
        SECRET_HEALTHCHECK_AUTH_KEY: process.env.SECRET_HEALTHCHECK_AUTH_KEY,
        NEXT_PUBLIC_BRANDFETCH_CLIENT_ID:
            process.env.NEXT_PUBLIC_BRANDFETCH_CLIENT_ID,
        NEXT_PUBLIC_DOCS_URL: process.env.NEXT_PUBLIC_DOCS_URL,
        STASH_PRO_PRODUCT_KEY: process.env.STASH_PRO_PRODUCT_KEY,
    },
});
