import "server-only";

import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { applySupabaseAuthResponseHeaders } from "./auth-cache-headers";
import { keys as env } from "./keys";
import type { Database } from "./types/supabase";

export type SupabaseClient = Awaited<
    ReturnType<typeof createSupabaseServiceClient>
>;

export const createSupabaseServiceClient = async (options?: {
    fetch?: typeof globalThis.fetch;
}) => {
    return await createClient<Database>(
        env().NEXT_PUBLIC_SUPABASE_URL as string,
        env().SUPABASE_SECRET_KEY as string,
        options?.fetch ? { global: { fetch: options.fetch } } : undefined,
    );
};

type SupabaseAuthServerClientOptions = {
    responseHeaders?: Headers;
};

export const createSupabaseAuthServerClient = async (
    options: SupabaseAuthServerClientOptions = {},
) => {
    const cookieStore = await cookies();

    return createServerClient<Database, "public">(
        env().NEXT_PUBLIC_SUPABASE_URL as string,
        env().NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
        {
            cookies: {
                getAll() {
                    return cookieStore.getAll();
                },
                setAll(cookiesToSet, headers) {
                    try {
                        for (const {
                            name,
                            value,
                            options: cookieOptions,
                        } of cookiesToSet) {
                            cookieStore.set(name, value, cookieOptions);
                        }
                        if (options.responseHeaders) {
                            applySupabaseAuthResponseHeaders(
                                options.responseHeaders,
                                headers,
                            );
                        }
                    } catch {
                        // The `setAll` method was called from a Server Component.
                        // This can be ignored if you have middleware refreshing
                        // user sessions.
                    }
                },
            },
        },
    );
};
