import { createBrowserClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { keys as env } from "./keys";
import type { Database } from "./types/supabase";

type BrowserSupabaseClient = ReturnType<
    typeof createBrowserClient<Database, "public">
>;

let browserClient: BrowserSupabaseClient | null = null;

export const createSupabaseBrowserClient = () => {
    if (browserClient) {
        return browserClient;
    }

    const databaseEnv = env();
    const browserClientOptions =
        databaseEnv.NEXT_PUBLIC_SUPABASE_PASSKEYS_ENABLED === "true"
            ? {
                  auth: {
                      experimental: {
                          passkey: true,
                      },
                  },
              }
            : undefined;

    const client = createBrowserClient<Database, "public">(
        databaseEnv.NEXT_PUBLIC_SUPABASE_URL as string,
        databaseEnv.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
        browserClientOptions,
    );
    browserClient = client;

    return client;
};

export const supabaseAuthClient = createClient<Database>(
    env().NEXT_PUBLIC_SUPABASE_URL as string,
    env().NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    {
        auth: {
            autoRefreshToken: false,
            persistSession: false,
            detectSessionInUrl: false,
        },
    },
);
