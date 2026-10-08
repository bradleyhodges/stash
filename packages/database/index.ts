export { createClient as primativeCreateClient } from "@supabase/supabase-js";
export {
    applySupabaseAuthResponseHeaders,
    SUPABASE_AUTH_CACHE_HEADERS,
} from "./auth-cache-headers";
export { createSupabaseBrowserClient, supabaseAuthClient } from "./browser";
export {
    createSupabaseAuthServerClient,
    createSupabaseServiceClient,
    type SupabaseClient,
} from "./server";
export type * from "./types/supabase";
